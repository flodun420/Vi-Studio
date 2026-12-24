"""Web search for Vi: providers, news feeds and reading public pages. Only the user's question leaves the computer."""
import http.client
import ipaddress
import json
import re
import socket
import ssl
import time
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urljoin, urlparse, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree as ET

if __package__:
    from .common import OPEN_WEBUI, AppError
else:
    from common import OPEN_WEBUI, AppError


class NoSearchRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class DDGResults(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items=[]
        self.field=self.tag=None

    def handle_starttag(self,tag,attrs):
        attr=dict(attrs)
        classes=(attr.get("class") or "").split()
        if "result__a" in classes:
            link=attr.get("href") or ""
            try:
                parsed=urlparse(link)
                if parsed.hostname in ("duckduckgo.com","www.duckduckgo.com","html.duckduckgo.com") or link.startswith("/l/"):
                    link=parse_qs(parsed.query).get("uddg",[""])[0]
            except ValueError:
                link=""
            self.items.append({"title":"","link":link,"snippet":""})
            self.tag,self.field=tag,"title"
        elif "result__snippet" in classes and self.items:
            self.tag,self.field=tag,"snippet"

    def handle_endtag(self,tag):
        if tag==self.tag:self.tag=self.field=None

    def handle_data(self,text):
        if self.field:self.items[-1][self.field]+=text


class NewsRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        dest=urlparse(newurl)
        if dest.scheme=="https" and dest.netloc=="news.google.com" and dest.path.startswith("/rss"):
            return super().redirect_request(req,fp,code,msg,headers,newurl)
        return None


def news_url(query):
    words=re.sub(r"[^a-zà-ÿ0-9]+"," ",query.lower()).split()
    broad=set("what s are the show give tell me please latest headlines top breaking current today todays news of in for from us usa united states america american les des de aux du la le quelles sont actualités actualites infos dernières dernières aujourd hui états etats unis".split())
    usa=bool(re.search(r"\b(?:usa|us|u\.s\.?a?|united states|[ée]tats[- ]unis|america)\b",query,re.I))
    fr=bool(re.search(r"\b(?:actualit[ée]s?|infos|aujourd|france|français|dernières)\b",query,re.I))
    locale='hl=fr&gl=FR&ceid=FR:fr' if fr and not usa else 'hl=en-US&gl=US&ceid=US:en'
    base='https://news.google.com/rss/'
    if usa and set(words)<=broad:
        return base+'headlines/section/topic/NATION?'+locale
    topic=re.sub(r"\b(?:today|latest|news|headlines|breaking|actualités|infos|aujourd.hui)\b"," ",query,flags=re.I)
    topic=" ".join(topic.split()).strip(" ?")
    if not topic or set(topic.lower().split())<=broad:
        return base+'?'+locale
    return base+'search?'+urlencode({"q":topic+" when:1d"})+'&'+locale


def news_items(raw,query):
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise ValueError("Unsafe feed")
    try:
        feed=ET.fromstring(raw)
    except ET.ParseError:
        raise ValueError("Invalid news feed") from None
    now=datetime.now(timezone.utc)
    today=bool(re.search(r"\btoday\b|aujourd.hui",query,re.I))
    items=[];seen=set()
    for item in feed.findall("./channel/item")[:100]:
        try:
            stamp=parsedate_to_datetime(item.findtext("pubDate") or "")
            if not stamp.tzinfo or not 0<=(now-stamp).total_seconds()<=86400:continue
            local=stamp.astimezone()
            if today and local.date()!=now.astimezone().date():continue
        except (ValueError,TypeError,OverflowError,IndexError):continue
        title=" ".join((item.findtext("title") or "").split())[:220]
        publisher=" ".join((item.findtext("source") or "").split())[:65]
        link=(item.findtext("link") or "").strip()
        if not title or not link.startswith("https://news.google.com/") or title.casefold() in seen:continue
        seen.add(title.casefold())
        label=local.strftime("%Y-%m-%d %H:%M %Z")+" · "+title
        if publisher and publisher not in title:label+=" · "+publisher
        items.append({"title":title,"link":link,"snippet":label,"label":label})
    if not items:
        raise AppError(502,"no_sources","No dated headlines matched this time window. Try a topic without today for the last 24 hours.")
    return {"items":items}


def external_search(state,provider,query):
    if provider=="google":
        token=state.credentials.get("serper")
        if not token or not re.fullmatch(r"[A-Za-z0-9._-]{8,256}",token):
            raise AppError(400,"serper_key","Google requires a Serper API key. Save one in Settings → Web search.")
        req=Request("https://google.serper.dev/search",data=json.dumps({"q":query,"num":5}).encode(),
                    headers={"Content-Type":"application/json","Accept":"application/json"})
        req.add_unredirected_header("X-API-KEY",token)
        label="Google via Serper"
    elif provider=="news":
        req=Request(news_url(query),headers={"Accept":"application/rss+xml, application/xml"})
        label="Google News"
    elif provider=="duckduckgo":
        req=Request("https://html.duckduckgo.com/html/?"+urlencode({"q":query}),
                    headers={"User-Agent":"ViStudio/1.6","Accept":"text/html"})
        label="DuckDuckGo"
    else:
        raise AppError(400,"provider","Select a supported search engine in Settings.")
    try:
        with build_opener(NewsRedirect() if provider=="news" else NoSearchRedirect()).open(req,timeout=22) as r:
            raw=r.read(2_000_000)
            if provider=="news":return news_items(raw,query)
            if provider=="google":
                data=json.loads(raw)
                return {"items":data.get("organic",[]) if isinstance(data,dict) else []}
            if r.status==202 or b"anomaly-modal" in raw or b"challenge-form" in raw:
                raise AppError(429,"challenge","DuckDuckGo requires verification. Select another engine next to the globe, then send again.")
            parser=DDGResults()
            parser.feed(raw.decode("utf-8","replace"))
            parser.close()
            return {"items":parser.items}
    except HTTPError as exc:
        exc.close()
        raise AppError(502,"provider_http",f"{label} returned HTTP {exc.code}. Check provider access in Settings.") from None
    except (ValueError,OSError,TimeoutError,URLError):
        raise AppError(502,"provider_down",label+" is unavailable. Try again or change the engine in Settings.") from None


_READERS=ThreadPoolExecutor(max_workers=6)
_US_FEEDS=(("CBS News","https://www.cbsnews.com/latest/rss/us"),
           ("NPR","https://feeds.npr.org/1003/rss.xml"),
           ("ABC News","https://feeds.abcnews.com/abcnews/usheadlines"))


def public_page(url):
    if not isinstance(url,str) or len(url)>2048 or re.search(r'[\s\x00-\x1f\\]',url):raise ValueError()
    u=urlsplit(url)
    if u.scheme!="https" or u.port not in (443,None) or u.username is not None:raise ValueError()
    if not re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,}',u.hostname or ''):raise ValueError()
    if u.hostname.endswith(('.internal','.local','.localhost','.test','.invalid','.onion')):raise ValueError()
    return u


def get_public(url,feed=False):
    deadline=time.monotonic()+7
    for _ in range(4):
        u=public_page(url)
        if u.hostname in ('example.org','example.com','example.net'):raise ValueError()
        ips=[ipaddress.ip_address(a[4][0]) for a in socket.getaddrinfo(u.hostname,443,socket.AF_INET,socket.SOCK_STREAM)]
        if not ips or any(not ip.is_global or ip.is_multicast or ip.is_reserved for ip in ips):raise ValueError()
        remaining=deadline-time.monotonic()
        if remaining<=0:raise TimeoutError()
        conn=http.client.HTTPSConnection(u.hostname,timeout=min(remaining,4),context=ssl.create_default_context())
        # Keep hostname verification and SNI, connect only to the validated numeric address.
        conn._create_connection=lambda addr,timeout,*a,**kw:socket.create_connection((str(ips[0]),443),timeout)
        try:
            path=(u.path or '/')+('?'+u.query if u.query else '')
            conn.request('GET',path,headers={'Accept':'application/rss+xml, application/xml, text/xml' if feed else 'text/html, application/xhtml+xml','User-Agent':'ViStudio/1.8 (article reader)','Accept-Encoding':'identity','Connection':'close'})
            with conn.getresponse() as r:
                if r.status in (301,302,303,307,308):
                    url=urljoin(url,r.getheader("Location") or '')
                    continue
                if r.status!=200 or r.getheader("Content-Encoding","identity")!='identity':raise ValueError()
                if not feed and r.headers.get_content_type() not in ('text/html','application/xhtml+xml'):raise ValueError()
                raw=bytearray()
                while len(raw)<1_600_000:
                    if time.monotonic()>deadline:raise TimeoutError()
                    chunk=r.read1(32768)
                    if not chunk:break
                    raw.extend(chunk)
                if feed:return bytes(raw)
                return raw.decode(r.headers.get_content_charset() or 'utf-8','replace')
        finally:conn.close()
    raise ValueError()


class ArticleText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip=None;self.article=False;self.tag=None;self.buf=[];self.paras=[];self.main=[];self.date='';self.title=''
    def handle_starttag(self,tag,attrs):
        if self.skip:return
        if tag in ('script','style','nav','footer','aside','form','noscript','iframe','template','svg','header'):
            self.skip=tag;return
        if tag=='article':self.article=True
        if tag=='meta':
            d=dict(attrs)
            if (d.get('property') or d.get('name')) in ('article:published_time','datePublished','date'):
                self.date=(d.get('content') or '')[:32]
        if tag in ('p','h1','title'):self.tag=tag;self.buf=[]
    def handle_data(self,data):
        if self.tag and not self.skip:self.buf.append(data)
    def handle_endtag(self,tag):
        if self.skip:
            if tag==self.skip:self.skip=None
            return
        if tag=='article':self.article=False
        if tag!=self.tag:return
        text=' '.join(''.join(self.buf).split())
        if tag in ('h1','title') and (not self.title or tag=='h1'):self.title=text[:160]
        if tag=='p' and len(text)>=45 and not re.search(r'accept cookies|subscribe to|sign up for|privacy policy|enable javascript|all rights reserved|newsletter|advertisement',text,re.I):
            self.paras.append(text)
            if self.article:self.main.append(text)
        self.tag=None;self.buf=[]


def read_one(x):
    u=public_page(x["url"])
    if u.path in ('','/'):return x
    page=ArticleText()
    page.feed(get_public(x["url"]));page.close()
    if u.hostname=="news.google.com" and not page.main:return x
    text='\n'.join(dict.fromkeys(page.main or page.paras))
    if len(text)<240:return x
    y={**x,"evidence":"Article excerpt","article_text":text[:3000]}
    if page.title:y["title"]=page.title
    if not y.get("published") and re.match(r'^\d{4}-\d\d-\d\d',page.date):y["published"]=page.date
    return y


def us_summary(question):
    q=question.lower()
    if not re.search(r'\b(news|headlines|stories|actualités|infos)\b',q):return False
    if not re.search(r'\b(usa|united states|us|u\.s\.?a?|[ée]tats[- ]unis|america)\b',q):return False
    tokens=set(re.findall(r'[a-zà-ÿ]+',q))
    generic=set("give tell show get me us the today s top five ten latest current news of stories in usa with sources and publication dates headlines for what are from please breaking america united states u a summary summarize brief report main most important this days last hours donnes donne moi les actualités infos du jour aux états etats unis aujourd hui et avec des dates de publication principales cinq dernières".split())
    return tokens<=generic


def feed_articles(source,query):
    publisher,url=source
    raw=get_public(url,True)
    if b"<!DOCTYPE" in raw.upper() or b'<!ENTITY' in raw.upper() or b'\x00' in raw:raise ValueError()
    now=datetime.now(timezone.utc);out=[]
    for node in ET.fromstring(raw).findall('./channel/item')[:60]:
        try:
            stamp=parsedate_to_datetime(node.findtext('pubDate') or '')
            if not stamp.tzinfo or not 0<=(now-stamp).total_seconds()<=86400:continue
            local=stamp.astimezone()
            if re.search(r'today|aujourd',query,re.I) and local.date()!=now.astimezone().date():continue
            link=(node.findtext('link') or '').strip()
            if public_page(link).path in ('','/'):continue
        except (ValueError,TypeError,OverflowError,IndexError):continue
        title=" ".join((node.findtext('title') or '').split())[:170]
        if not title:continue
        desc=' '.join(unescape(re.sub('<[^>]*>',' ',node.findtext('description') or '')).split())[:700]
        out.append(dict(url=link,title=title,snippet=desc or title,published=local.strftime('%Y-%m-%d %H:%M %Z'),publisher=publisher,evidence='Feed summary' if desc and desc!=title else 'Headline'))
    return out


def parallel_read(fn,values,seconds,default):
    jobs=[_READERS.submit(fn,v) for v in values]
    if jobs:wait(jobs,timeout=seconds)
    rows=[]
    for job,v in zip(jobs,values):
        try:
            if job.done():rows.append(job.result());continue
            job.cancel()
        except Exception:pass
        rows.append(default(v))
    return rows


def enrich_sources(query,sources):
    rows=[]
    if us_summary(query):
        groups=parallel_read(lambda f:feed_articles(f,query),_US_FEEDS,8,lambda f:[])
        for i in range(10):
            for group in groups:
                if i<len(group):rows.append(group[i])
    for src in sources:
        host=urlparse(src['url']).hostname
        if rows and (host=='news.google.com' or urlparse(src['url']).path in ('','/')):continue
        rows.append({**src,"evidence":"Headline" if src.get('label') else "Search snippet"})
    chosen=[];seen=set()
    for x in rows:
        k=x['title'].casefold()
        if k in seen:continue
        seen.add(k);chosen.append(x)
        if len(chosen)==5:break
    results=parallel_read(read_one,chosen,8,lambda x:x)
    for i,x in enumerate(results,1):
        x["id"]=i
        title=x.get("label") or x["title"]
        x["label"]=" · ".join(filter(None,[x["evidence"],x.get("publisher") or urlparse(x["url"]).hostname,x.get("published")," ".join(title.split())]))
    return results


def web_followup(chat,reply):
    """Use only the last web exchange in this chat. No account data or source URLs."""
    rows=chat.get("messages",[])
    if not isinstance(reply,str) or not reply.strip() or len(reply)>500 or len(rows)<2:return None
    if re.match(r"(?i)^\s*(https?://|new topic\b|new search\b|autre sujet\b|nouvelle recherche\b)",reply):return None
    if re.fullmatch(r"(?i)\s*(?:no|non|no thanks|non merci|stop|cancel|pas maintenant)[.,!\s]*",reply):return None
    last=rows[-1]
    if last.get("role")!="assistant" or rows[-2].get("role")!="user":return None
    answer,sep,_=last["content"].rpartition("\n\nWeb sources:\n")
    if not sep:return None
    tail=re.sub(r"(?:\s*\[[\d, ]+\]|\s*\*)+$","",answer.strip()).strip()
    question=re.search(r"(?:^|[.!?]\s+|\n)([^\n?]{3,350}\?)\s*$",tail)
    if not question:return None
    question=question.group(1).strip()
    original=rows[-2]["content"].strip()
    if original.startswith("https://"):
        original=answer.splitlines()[0][:130]
    def compact(value):
        value=re.sub(r"(?i)https?://\S+|\S+@\S+|\[[\d, ]+\]"," ",value)
        value=re.sub(r"(?i)\b(would you like me to|do you want me to|would you like|do you want|should i|can i|shall i|can you|please|show me|tell me|give me|look up|search for|find out|veux-tu que je|souhaites-tu que je|voulez-vous que je|est-ce que tu veux|peux-tu|rechercher|cherche|about|check|more|details|also|search|for|the|of|to|on|and|or|in|a|an|les|le|la|des|du|un|une|de|sur|et|ou|pour)\b"," ",value)
        return ' '.join(re.findall(r"[\w+.'’-]+",value)).strip(".")
    terms=compact(original)[:195]
    focus=compact(question)[:140]
    extra=compact(re.sub(r"(?i)^\s*(yes|oui|sure|ok|okay|please|absolutely|go ahead|vas-y|bien sûr|no|non)\b[,! ]*","",reply))[:160]
    query=' '.join(filter(None,[terms,focus,extra])).strip()
    if not query:return None
    return {"previous_search":original[:500],"assistant_question":question,"search_query":query}


def vi_web_search(state, key, query, provider="openwebui"):
    """Use only the current question as a search query."""
    if not isinstance(query, str) or not query.strip() or len(query)>500:
        raise AppError(400,"search_query","Enter a search question of up to 500 characters.")
    if provider!="openwebui":
        data=external_search(state,provider,query.strip())
    else:
        if re.search(r"\b(news|headlines|actualités|infos)\b",query,re.I) and re.search(r"today|latest|aujourd|dernières",query,re.I):
            query+=" "+datetime.now().strftime("%Y-%m-%d")+" headlines"
        req=Request(OPEN_WEBUI+"/api/v1/retrieval/process/web/search",
            data=json.dumps({"queries":[query.strip()]}).encode(),
            headers={"Authorization":"Bearer "+key,"Content-Type":"application/json","Accept":"application/json"})
        try:
            with state.http_open(req,timeout=60) as response:
                data=json.loads(response.read(8_000_001))
        except HTTPError as exc:
            exc.close()
            reason={401:"Unlock the vault and check your Open WebUI key.",
                    403:"Check Web Search permissions and API key endpoint access in Open WebUI.",
                    404:"This Open WebUI server does not expose the web search endpoint.",
                    422:"The Open WebUI search API format is incompatible.",
                    429:"The search provider is rate limited. Try again later."}.get(exc.code,"Check the search engine configuration in Open WebUI.")
            raise AppError(502,"search_failed",f"Web search failed ({exc.code}). "+reason) from None
        except (ValueError,OSError,TimeoutError,URLError):
            raise AppError(502,"search_failed","Search unavailable. Check the Open WebUI search service.") from None
    results=[]
    items=data.get("items") if isinstance(data,dict) else None
    for item in items if isinstance(items,list) else []:
        if not isinstance(item,dict):continue
        link=item.get("link") or item.get("url")
        snippet=item.get("snippet") or item.get("content")
        if not isinstance(link,str) or not isinstance(snippet,str) or not snippet.strip():continue
        if len(link)>2048 or re.search(r'[\s\x00-\x1f\\]',link):continue
        try:
            u=urlparse(link)
            if u.scheme not in ("https","http") or not u.hostname or u.username is not None:continue
            if u.hostname=="localhost" or u.hostname.endswith((".local",".localhost",".internal")):continue
            if not re.fullmatch(r'[A-Za-z0-9.-]+\.[A-Za-z]{2,}',u.hostname):continue
            if u.port not in (None,80,443):continue
        except ValueError:continue
        if any(x["url"]==link for x in results):continue
        results.append({"id":len(results)+1,"url":link,"title":" ".join(str(item.get("title") or u.hostname).split())[:140],
                        "snippet":" ".join(snippet.split())[:1000]})
        if provider=="news":results[-1]["label"]=item["label"]
        if len(results)==5:break
    if not results:
        raise AppError(502,"no_sources","No usable web results. Try another query or choose a different engine in Settings.")
    return results

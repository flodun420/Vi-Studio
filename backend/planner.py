"""Private planner storage and local-calendar calculations."""
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

PRIORITIES = ('low', 'normal', 'high')
REPEATS = ('none', 'daily', 'weekly', 'monthly')
MAX_ITEMS = 10000
MAX_RESULTS = 2000


class PlannerError(ValueError):
    pass


def fail(message):
    raise PlannerError(message)


def string(value, limit, required=False):
    if not isinstance(value, str) or len(value) > limit or re.search(r'[\x00\ud800-\udfff]', value):
        fail('Invalid text or text too long.')
    value = value.strip()
    if required and not value:
        fail('Enter a title.')
    return value


def day(value):
    try:
        if not isinstance(value, str) or len(value) != 10:
            raise ValueError()
        d = date.fromisoformat(value)
        if not date(1900, 1, 1) <= d <= date(9998, 12, 31):
            raise ValueError()
        return d
    except (ValueError, TypeError):
        fail('Choose a valid date.')


def moment(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}', value):
        fail('Choose a valid date and time.')
    day(value[:10])
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        fail('Choose a valid date and time.')


def now():
    return datetime.now().isoformat(timespec='seconds')


def schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS planner_items(
        id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('event','task')),
        title TEXT NOT NULL, notes TEXT NOT NULL, category TEXT NOT NULL,
        project TEXT NOT NULL, priority TEXT NOT NULL, start TEXT NOT NULL,
        end TEXT NOT NULL, all_day INTEGER NOT NULL, repeat TEXT NOT NULL,
        until_day TEXT NOT NULL, reminder INTEGER NOT NULL, due TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0,
        updated TEXT NOT NULL, ics_uid TEXT UNIQUE)""")
    db.execute("""CREATE TABLE IF NOT EXISTS planner_steps(
        id TEXT PRIMARY KEY, parent TEXT NOT NULL REFERENCES planner_items(id) ON DELETE CASCADE,
        title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS planner_history(
        seq INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, title TEXT NOT NULL,
        action TEXT NOT NULL, at TEXT NOT NULL)""")
    if 'repeat_interval' not in {r[1] for r in db.execute('PRAGMA table_info(planner_items)')}:
        db.execute('ALTER TABLE planner_items ADD COLUMN repeat_interval INTEGER NOT NULL DEFAULT 1')
    db.execute('''CREATE TABLE IF NOT EXISTS planner_exceptions(
        item TEXT NOT NULL REFERENCES planner_items(id) ON DELETE CASCADE,
        occurrence TEXT NOT NULL, PRIMARY KEY(item, occurrence))''')
    db.execute('CREATE INDEX IF NOT EXISTS planner_events ON planner_items(kind,deleted,start)')
    db.execute('CREATE INDEX IF NOT EXISTS planner_tasks ON planner_items(kind,deleted,done,due)')
    db.execute('CREATE INDEX IF NOT EXISTS planner_steps_parent ON planner_steps(parent,position)')


def projects(db):
    rows = [dict(id='assistant:'+r['id'], name=r['name'], source='Assistant') for r in db.execute('SELECT id,name FROM projects ORDER BY name COLLATE NOCASE LIMIT 1000')]
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='writer_nodes'").fetchone():
        has_bin = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='writer_bin'").fetchone()
        condition = ' AND id NOT IN (SELECT root FROM writer_bin)' if has_bin else ''
        rows += [dict(id='writer:'+r['id'], name=r['name'], source='Writer') for r in db.execute('SELECT id,name FROM writer_nodes WHERE parent IS NULL AND kind NOT IN (\'Universe\',\'NoteFolder\')'+condition+' ORDER BY name COLLATE NOCASE LIMIT 1000')]
    return rows


def payload(data, known_projects, old=None):
    kind = data.get('kind')
    if kind not in ('event','task') or old and old['kind'] != kind:
        fail('Invalid item type.')
    title = string(data.get('title'), 200, True)
    category = string(data.get('category',''), 80)
    notes = string(data.get('notes',''), 4000)
    project = string(data.get('project',''), 128)
    if project and project not in known_projects and (not old or project != old['project']):
        fail('Project no longer exists.')
    priority = data.get('priority','normal')
    if priority not in PRIORITIES:
        fail('Invalid priority.')
    start = end = due = until = ''
    repeat = 'none'
    all_day = 0
    reminder = -1
    if kind == 'event':
        a, b = moment(data.get('start')), moment(data.get('end'))
        if not timedelta(0) < b-a <= timedelta(days=366):
            fail('End must be after start, within one year.')
        start, end = a.isoformat(timespec='minutes'), b.isoformat(timespec='minutes')
        all_day = data.get('all_day',False)
        if type(all_day) is not bool or all_day and (a.time() != datetime.min.time() or b.time() != datetime.min.time()):
            fail('Invalid all-day dates.')
        repeat = data.get('repeat','none')
        if repeat not in REPEATS:
            fail('Invalid recurrence.')
        if data.get('until_day') and repeat != 'none':
            until = str(day(data['until_day']))
            if until < start[:10]:
                fail('Repeat end must follow the first date.')
        reminder = data.get('reminder',-1)
        if type(reminder) is not int or reminder not in (-1,0,5,15,30,60,1440):
            fail('Invalid reminder.')
    elif data.get('due'):
        due = str(day(data['due']))
    try:
        interval = int(data.get('repeat_interval', old['repeat_interval'] if old else 1))
        if not 1 <= interval <= 365:
            raise ValueError()
    except (ValueError,TypeError):
        fail('Repeat interval must be between 1 and 365.')
    return dict(repeat_interval=interval,kind=kind,title=title,notes=notes,category=category,project=project,priority=priority,
                start=start,end=end,all_day=int(all_day),repeat=repeat,until_day=until,reminder=reminder,due=due)


def log(db, row, action):
    db.execute('INSERT INTO planner_history(item,title,action,at) VALUES(?,?,?,?)',(row['id'],row['title'],action,now()))


def insert(db, fields, uid=None):
    if db.execute('SELECT count(*) FROM planner_items').fetchone()[0] >= MAX_ITEMS:
        fail('Planner storage limit reached (10,000 items).')
    ident = uuid.uuid4().hex
    row = dict(fields,id=ident,updated=now(),ics_uid=uid)
    db.execute('INSERT INTO planner_items('+','.join(row)+') VALUES('+','.join(':'+k for k in row)+')',row)
    log(db,row,'Created')
    return ident


def occurrence(row, first, last):
    a,b = moment(row['start']),moment(row['end'])
    duration = b-a
    if row['repeat']=='none':
        if a < last and b > first:
            yield dict(row, occurrence_start=row['start'],occurrence_end=row['end'])
        return
    current = max(a.date(),(first-duration).date())
    stop = min(last.date(), day(row['until_day']) if row['until_day'] else last.date())
    while current <= stop:
        offset = (current-a.date()).days
        interval=row.get('repeat_interval',1)
        months=(current.year-a.year)*12+current.month-a.month
        match = row['repeat']=='daily' and offset%interval==0 or row['repeat']=='weekly' and offset%(7*interval)==0 or row['repeat']=='monthly' and current.day==a.day and months%interval==0
        if match:
            start = datetime.combine(current,a.time())
            end = start+duration
            if start < last and end > first:
                yield dict(row,occurrence_start=start.isoformat(timespec='minutes'),occurrence_end=end.isoformat(timespec='minutes'))
        current += timedelta(days=1)


def calendar_rows(db, first, last):
    result = []
    for row in db.execute("SELECT * FROM planner_items WHERE kind='event' AND deleted=0 AND start<? AND (repeat!='none' OR end>?) AND (until_day='' OR until_day>=?) ORDER BY start,id",
                          (last.isoformat(timespec='minutes'), first.isoformat(timespec='minutes'), str((first-timedelta(days=366)).date()))):
        excluded={r[0] for r in db.execute('SELECT occurrence FROM planner_exceptions WHERE item=?',(row['id'],))}
        for item in occurrence(dict(row),first,last):
            if item['occurrence_start'] in excluded:
                continue
            result.append(item)
            if len(result)>MAX_RESULTS:
                fail('Too many events in this period. Open a shorter period.')
    return sorted(result,key=lambda r:(r['occurrence_start'],r['title'].casefold(),r['id']))


def task_counts(db,today):
    return dict(db.execute("""SELECT count(*) AS open, count(CASE WHEN due!='' AND due<=? THEN 1 END) AS due
        FROM planner_items WHERE kind='task' AND done=0 AND deleted=0""",(str(today),)).fetchone())


def summary(db, today):
    first=datetime.combine(today,datetime.min.time())
    last=first+timedelta(days=1)
    events=calendar_rows(db,first,last)
    current=datetime.now()
    # Actual local clock, including reminders for the following day.
    alerts=[]
    if today==current.date():
        for e in calendar_rows(db,first,last+timedelta(days=1)):
            a,b=moment(e['occurrence_start']),moment(e['occurrence_end'])
            if e['reminder']>=0 and a-timedelta(minutes=e['reminder'])<=current<b:
                alerts.append(dict(id=e['id'],title=e['title'],start=e['occurrence_start']))
    tasks=task_counts(db,today)
    upcoming=[e for e in events if moment(e['occurrence_end'])>current]
    return dict(events=len(events),next=upcoming[0] if upcoming else None, reminders=alerts[:50],open=tasks['open'],due=tasks['due'])


def read(state, params):
    today=day(params.get('day',str(date.today())))
    mode=params.get('mode','summary')
    with state.db_session() as db:
        schema(db)
        if mode=='summary':
            return summary(db,today)
        if mode=='missed':
            current=datetime.now()
            first=datetime.combine(current.date()-timedelta(days=7),datetime.min.time())
            rows=[e for e in calendar_rows(db,first,current) if moment(e['occurrence_end'])<current]
            return dict(events=rows[-100:])
        if mode=='item':
            row=db.execute('SELECT * FROM planner_items WHERE id=? AND deleted=0',(params.get('id',''),)).fetchone()
            if not row:
                fail('Item no longer exists.')
            item=dict(row)
            if item['kind']=='event':
                # A series opens on its next date; one that has ended, on no date in particular.
                first=datetime.combine(today,datetime.min.time()) if item['repeat']!='none' else moment(item['start'])
                skipped={r[0] for r in db.execute('SELECT occurrence FROM planner_exceptions WHERE item=?',(item['id'],))}
                upcoming=(e for e in occurrence(item,first,first+timedelta(days=1100)) if e['occurrence_start'] not in skipped)
                item=next(upcoming,item)
            return dict(item=item)
        if mode=='tasks_summary':
            return task_counts(db,today)
        if mode=='calendar':
            start=day(params.get('start'))
            end=day(params.get('end'))
            if not 0 < (end-start).days <= 42:
                fail('Choose a period of 1–42 days.')
            due=[dict(r) for r in db.execute("SELECT * FROM planner_items WHERE kind='task' AND deleted=0 AND due>=? AND due<? ORDER BY due,CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,updated DESC,id",(str(start),str(end)))]
            return dict(events=calendar_rows(db,datetime.combine(start,datetime.min.time()),datetime.combine(end,datetime.min.time())),tasks=due,projects=projects(db),summary=summary(db,today))
        if mode not in ('tasks','history'):
            fail('Invalid planner view.')
        try:
            page=int(params.get('page','0'))
            if not 0 <= page <= 100000:
                raise ValueError()
        except (ValueError,TypeError):
            fail('Invalid page.')
        if mode=='history':
            rows=[dict(r) for r in db.execute('SELECT * FROM planner_history ORDER BY seq DESC LIMIT 101 OFFSET ?', (page*100,))]
            return dict(history=rows[:100],more=len(rows)>100)
        status=params.get('status','open')
        clauses={'open':'deleted=0 AND done=0','done':'deleted=0 AND done=1','archived':'deleted=1','all':'deleted=0'}
        if status not in clauses:
            fail('Invalid task filter.')
        where=clauses[status]
        if status!='archived':
            where+=" AND kind='task'"
        if params.get('category'):
            where+=' AND category=?'
            args=[string(params['category'],80)]
        else:
            args=[]
        rows=[dict(r) for r in db.execute("SELECT * FROM planner_items WHERE "+where+" ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, CASE WHEN due='' THEN '9999' ELSE due END, updated DESC,id LIMIT 101 OFFSET ?",(*args,page*100))]
        for r in rows[:100]:
            r['steps']=[dict(s) for s in db.execute('SELECT id,title,done FROM planner_steps WHERE parent=? ORDER BY position,id',(r['id'],))]
        categories=[r[0] for r in db.execute("SELECT DISTINCT category FROM planner_items WHERE kind='task' AND deleted=0 AND category!='' ORDER BY category LIMIT 1000")]
        return dict(items=rows[:100],more=len(rows)>100,projects=projects(db),categories=categories,summary=task_counts(db,today))


def change(state,data):
    if not isinstance(data,dict):
        fail('Expected an object.')
    op=data.get('op')
    with state.db_session() as db:
        schema(db)
        db.execute('BEGIN IMMEDIATE')
        if op=='import':
            return import_calendar(db,data.get('ics'))
        ident=data.get('id')
        old=db.execute('SELECT * FROM planner_items WHERE id=?',(ident,)).fetchone() if isinstance(ident,str) and ident else None
        if ident and not old:
            fail('Item no longer exists.')
        if op=='save':
            if old and old['deleted']:
                fail('Restore the item before editing.')
            fields=payload(data,{p['id'] for p in projects(db)},old)
            if old:
                db.execute('UPDATE planner_items SET '+','.join(k+'=:'+k for k in fields)+',updated=:updated WHERE id=:id',dict(fields,updated=now(),id=ident))
                log(db,dict(old,title=fields['title']),'Updated')
            else:
                ident=insert(db,fields)
            return dict(ok=True,id=ident)
        if not old:
            fail('Select an item.')
        if op=='delete':
            # Subtasks and skipped dates go with the item; history holds its title, so it goes too.
            db.execute('DELETE FROM planner_steps WHERE parent=?',(ident,))
            db.execute('DELETE FROM planner_exceptions WHERE item=?',(ident,))
            db.execute('DELETE FROM planner_history WHERE item=?',(ident,))
            db.execute('DELETE FROM planner_items WHERE id=?',(ident,))
            return dict(ok=True,id=ident)
        if op=='skip_occurrence':
            if old['kind']!='event' or old['deleted'] or old['repeat']=='none':
                fail('Select a recurring event.')
            at=moment(data.get('occurrence'))
            matches=list(occurrence(dict(old),at,at+timedelta(minutes=1)))
            if not any(x['occurrence_start']==at.isoformat(timespec='minutes') for x in matches):
                fail('Occurrence no longer exists.')
            db.execute('INSERT OR IGNORE INTO planner_exceptions(item,occurrence) VALUES(?,?)',(ident,at.isoformat(timespec='minutes')))
            log(db,old,'Occurrence skipped')
            return dict(ok=True,id=ident)
        if op in ('archive','restore','complete'):
            if op=='complete':
                if old['kind']!='task' or old['deleted']:
                    fail('Select an active task.')
                done=data.get('done')
                if type(done) is not bool:
                    fail('Invalid completion state.')
                db.execute('UPDATE planner_items SET done=?,updated=? WHERE id=?',(int(done),now(),ident))
                action='Completed' if done else 'Reopened'
            else:
                db.execute('UPDATE planner_items SET deleted=?,updated=? WHERE id=?',(int(op=='archive'),now(),ident))
                action='Archived' if op=='archive' else 'Restored'
        elif op in ('step_add','step_edit','step_done','step_delete'):
            if old['kind']!='task' or old['deleted']:
                fail('Select an active task.')
            sid=data.get('step')
            step=db.execute('SELECT * FROM planner_steps WHERE id=? AND parent=?',(sid,ident)).fetchone() if isinstance(sid,str) else None
            if op=='step_add':
                count=db.execute('SELECT count(*) FROM planner_steps WHERE parent=?',(ident,)).fetchone()[0]
                if count>=100:
                    fail('A task can contain up to 100 subtasks.')
                position=db.execute('SELECT coalesce(max(position),0)+1 FROM planner_steps WHERE parent=?',(ident,)).fetchone()[0]
                db.execute('INSERT INTO planner_steps VALUES(?,?,?,0,?)',(uuid.uuid4().hex,ident,string(data.get('title'),200,True),position))
            elif not step:
                fail('Subtask no longer exists.')
            elif op=='step_edit':
                db.execute('UPDATE planner_steps SET title=? WHERE id=?',(string(data.get('title'),200,True),sid))
            elif op=='step_delete':
                db.execute('DELETE FROM planner_steps WHERE id=?',(sid,))
            else:
                if type(data.get('done')) is not bool:
                    fail('Invalid completion state.')
                db.execute('UPDATE planner_steps SET done=? WHERE id=?',(int(data['done']),sid))
            db.execute('UPDATE planner_items SET updated=? WHERE id=?',(now(),ident))
            action={'step_add':'Subtask added','step_edit':'Subtask edited','step_done':'Subtask updated','step_delete':'Subtask removed'}[op]
        else:
            fail('Invalid planner action.')
        log(db,old,action)
        return dict(ok=True,id=ident)


def ical_escape(value):
    return value.replace('\\','\\\\').replace('\r\n','\n').replace('\r','\n').replace('\n','\\n').replace(';','\\;').replace(',','\\,')


def ical_unescape(value):
    return re.sub(r'\\([nN,;\\])',lambda m:'\n' if m[1].lower()=='n' else m[1],value)


def export_calendar(state):
    lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Vi Studio//Planner//EN','CALSCALE:GREGORIAN']
    with state.db_session() as db:
        schema(db)
        for e in db.execute("SELECT * FROM planner_items WHERE kind='event' AND deleted=0 ORDER BY start,id"):
            lines.extend(['BEGIN:VEVENT','UID:'+ical_escape(e['ics_uid'] or e['id']+'@vi-studio.local'),'DTSTAMP:'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')])
            for prop,key in [('DTSTART','start'),('DTEND','end')]:
                value=moment(e[key])
                lines.append(prop+(';VALUE=DATE:'+value.strftime('%Y%m%d') if e['all_day'] else ':'+value.strftime('%Y%m%dT%H%M%S')))
            lines.extend(['SUMMARY:'+ical_escape(e['title']),'DESCRIPTION:'+ical_escape(e['notes']),'CATEGORIES:'+ical_escape(e['category'])])
            if e['repeat']!='none':
                rule='FREQ='+e['repeat'].upper()+';INTERVAL='+str(e['repeat_interval'])
                if e['until_day']:
                    rule+=';UNTIL='+e['until_day'].replace('-','')+('' if e['all_day'] else 'T235959')
                lines.append('RRULE:'+rule)
            for ex in db.execute('SELECT occurrence FROM planner_exceptions WHERE item=? ORDER BY occurrence',(e['id'],)):
                when=moment(ex[0])
                lines.append('EXDATE'+(';VALUE=DATE:'+when.strftime('%Y%m%d') if e['all_day'] else ':'+when.strftime('%Y%m%dT%H%M%S')))
            if e['reminder']>=0:
                lines+=['BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Reminder','TRIGGER:-PT'+str(e['reminder'])+'M','END:VALARM']
            lines.append('END:VEVENT')
    lines.append('END:VCALENDAR')
    # RFC line folding at UTF-8 character boundaries.
    folded=[]
    for line in lines:
        part=''
        for c in line:
            if len((part+c).encode('utf-8'))>75:
                folded.append(part);part=' '
            part+=c
        folded.append(part)
    return ('\r\n'.join(folded)+'\r\n').encode('utf-8')


def import_calendar(db,raw):
    if not isinstance(raw,str) or len(raw)>1_000_000:
        fail('Choose an ICS file under 1 MB.')
    lines=re.sub(r'\r?\n[ \t]','',raw).splitlines()
    if not lines or lines[0].lstrip('\ufeff').upper()!='BEGIN:VCALENDAR' or lines[-1].upper()!='END:VCALENDAR':
        fail('Invalid ICS calendar.')
    events=[]; event=None; alarm=False
    for line in lines:
        key,sep,value=line.partition(':')
        if not sep:
            continue
        key=key.upper()
        if key=='BEGIN' and value.upper()=='VEVENT':
            if event is not None:fail('Invalid event.')
            event={}
        elif key=='END' and value.upper()=='VEVENT':
            if event is None:fail('Invalid event.')
            events.append(event);event=None;alarm=False
        elif event is not None:
            if key=='BEGIN' and value.upper()=='VALARM':alarm=True;continue
            if key=='END' and value.upper()=='VALARM':alarm=False;continue
            name=key.split(';',1)[0]
            if alarm:
                if name=='TRIGGER':event['ALARM']=(key,value)
                continue
            if name=='EXDATE':
                event.setdefault('EXDATES',[]).append((line.partition(':')[0],value))
                continue
            if name in ('RDATE','RECURRENCE-ID','DURATION'):
                fail('ICS contains unsupported recurrence exceptions or durations.')
            if name in ('DTSTART','DTEND','SUMMARY','DESCRIPTION','CATEGORIES','RRULE','UID'):
                if name in event:fail('Duplicate ICS property.')
                # Preserve case of timezone identifiers.
                event[name]=(line.partition(':')[0],value)
    if event is not None or not events or len(events)>1000:
        fail('Import 1–1,000 complete events per file.')
    def parse_time(pair):
        key,v=pair
        try:
            if re.fullmatch(r'\d{8}',v):
                return datetime.strptime(v,'%Y%m%d'),True
            dt=datetime.strptime(v.rstrip('Z'),'%Y%m%dT%H%M%S')
            tz=re.search(r'(?:^|;)TZID=([^;]+)',key,re.I)
            if v.endswith('Z'):
                dt=dt.replace(tzinfo=timezone.utc).astimezone().replace(tzinfo=None)
            elif tz:
                dt=dt.replace(tzinfo=ZoneInfo(tz[1].strip('"'))).astimezone().replace(tzinfo=None)
            return dt,False
        except (ValueError,ZoneInfoNotFoundError,OverflowError):
            fail('Unsupported ICS date or timezone.')
    added=skipped=0
    for e in events:
        if 'DTSTART' not in e:fail('ICS event is missing its start.')
        a,all_day=parse_time(e['DTSTART'])
        b,end_day=parse_time(e['DTEND']) if 'DTEND' in e else (a+timedelta(days=1) if all_day else a+timedelta(hours=1),all_day)
        if all_day!=end_day:fail('Mixed all-day and timed event.')
        get=lambda k,default='':ical_unescape(e.get(k,('',default))[1])
        uid=string(get('UID'),512)
        if uid and (db.execute('SELECT 1 FROM planner_items WHERE ics_uid=?',(uid,)).fetchone() or uid.endswith('@vi-studio.local') and db.execute('SELECT 1 FROM planner_items WHERE id=?',(uid.split('@')[0],)).fetchone()):
            skipped+=1;continue
        repeat='none';until=''
        if 'RRULE' in e:
            try:rule=dict(p.split('=',1) for p in get('RRULE').upper().split(';'))
            except ValueError:fail('Unsupported ICS recurrence.')
            repeat=rule.get('FREQ','').lower()
            if repeat not in REPEATS[1:] or set(rule)-{'FREQ','UNTIL','INTERVAL'} :
                fail('Only simple daily, weekly and monthly ICS recurrence is supported.')
            if 'UNTIL' in rule:
                until=str(parse_time(('',rule['UNTIL']))[0].date())
        reminder=-1
        if 'ALARM' in e:
            r=re.fullmatch(r'-PT(\d+)M',e['ALARM'][1])
            if r and int(r[1]) in (0,5,15,30,60,1440):reminder=int(r[1])
        fields=payload(dict(kind='event',title=get('SUMMARY','Untitled event'),notes=get('DESCRIPTION'),category=get('CATEGORIES'),
            start=a.isoformat(timespec='minutes'),end=b.isoformat(timespec='minutes'),all_day=all_day,repeat=repeat,until_day=until,reminder=reminder,repeat_interval=rule.get('INTERVAL','1') if 'RRULE' in e else 1),set())
        ident=insert(db,fields,uid or None)
        for key, values in e.get('EXDATES',[]):
            for value in values.split(','):
                ex, ex_day=parse_time((key,value))
                if ex_day!=all_day:
                    fail('Invalid exception date.')
                db.execute('INSERT OR IGNORE INTO planner_exceptions(item,occurrence) VALUES(?,?)',(ident,ex.isoformat(timespec='minutes')))
        added+=1
    return dict(ok=True,added=added,skipped=skipped)

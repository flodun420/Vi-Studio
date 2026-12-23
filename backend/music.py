"""Local MP3, FLAC and MP4 catalog and bounded streaming. All files remain in registered folders."""
from __future__ import annotations

import os
import re
import stat
import subprocess
import uuid
from contextlib import contextmanager
from pathlib import Path
from threading import Lock


class MusicError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


MAX_TAG = 4 * 1024 * 1024
MAX_TRACKS = 100_000
PAGE_SIZE = 60
QUEUE_LIMIT = 2000
MAX_SCAN_ENTRIES = 500_000
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
FILE_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
AUDIO_TYPES = {'.mp3':'audio/mpeg', '.flac':'audio/flac', '.mp4':'video/mp4', '.m4a':'audio/mp4'}
VORBIS = {'TITLE':'title', 'ARTIST':'artist', 'ALBUM':'album', 'TRACKNUMBER':'track'}
ATOMS = {b'\xa9nam':'title', b'\xa9ART':'artist', b'\xa9alb':'album'}


def synchsafe(raw):
    if any(b & 128 for b in raw):
        raise ValueError('Invalid ID3 size')
    n = 0
    for b in raw:
        n = (n << 7) | b
    return n


def clean(raw):
    return ''.join(c if c.isprintable() else ' ' for c in raw).strip()[:500]


def text_frame(raw):
    enc = {0:'latin-1', 1:'utf-16', 2:'utf-16-be', 3:'utf-8'}.get(raw[0]) if raw else None
    if not enc:
        return ''
    try:
        return clean(raw[1:].decode(enc, errors='replace').split('\0')[0].strip('\ufeff'))
    except UnicodeError:
        return ''


def tags(file, filename):
    """Title, artist, album and track number; never decodes artwork."""
    out = {'title':'', 'artist':'', 'album':'', 'track':''}
    suffix = Path(filename).suffix.lower()
    try:
        {'.flac':flac_tags, '.mp4':mp4_tags, '.m4a':mp4_tags}.get(suffix, id3_tags)(file, out)
    except (ValueError, UnicodeError):
        pass  # a damaged file keeps the fallbacks below
    out['title']=out['title'] or clean(Path(filename).stem) or 'Untitled'
    out['artist']=out['artist'] or 'Unknown artist'
    out['album']=out['album'] or 'Unknown album'
    return out


def flac_tags(file, out):
    """Vorbis comment block of a FLAC file."""
    if file.read(4) != b'fLaC':
        return
    for _ in range(128):
        head = file.read(4)
        if len(head) < 4:
            return
        size = int.from_bytes(head[1:], 'big')
        if head[0] & 0x7f != 4:
            if head[0] & 0x80:
                return
            file.seek(size, os.SEEK_CUR)
            continue
        if size > MAX_TAG:
            return
        raw = file.read(size)
        pos = 4 + int.from_bytes(raw[:4], 'little')
        count = int.from_bytes(raw[pos:pos+4], 'little')
        pos += 4
        for _ in range(min(count, 1000)):
            length = int.from_bytes(raw[pos:pos+4], 'little')
            pos += 4
            if pos + length > len(raw):
                return
            key, _, value = raw[pos:pos+length].decode('utf-8', 'replace').partition('=')
            name = VORBIS.get(key.upper())
            if name and not out[name]:
                out[name] = clean(value)
            pos += length
        return


def atoms(file, end):
    """Yield (kind, payload end) for the MP4 atoms before end; the file sits at each payload."""
    for _ in range(1000):
        start = file.tell()
        head = file.read(8)
        if start + 8 > end or len(head) < 8:
            return
        size, kind = int.from_bytes(head[:4], 'big'), head[4:]
        if size == 1:
            size = int.from_bytes(file.read(8), 'big')
        elif size == 0:
            size = end - start
        if size < file.tell() - start or start + size > end:
            return
        yield kind, start + size
        file.seek(start + size)


def mp4_tags(file, out):
    """moov/udta/meta/ilst text atoms and the track number."""
    end = file.seek(0, os.SEEK_END)
    file.seek(0)
    for wanted in (b'moov', b'udta', b'meta', b'ilst'):
        end = next((stop for kind, stop in atoms(file, end) if kind == wanted), None)
        if end is None:
            return
        if wanted == b'meta':
            file.seek(4, os.SEEK_CUR)  # version and flags
    for kind, stop in atoms(file, end):
        name = ATOMS.get(kind) or ('track' if kind == b'trkn' else None)
        size = stop - file.tell()
        if not name or size > MAX_TAG:
            continue
        data = file.read(size)
        if data[4:8] != b'data':
            continue
        value = data[16:int.from_bytes(data[:4], 'big')]
        if name != 'track':
            out[name] = clean(value.decode('utf-8', 'replace'))
        elif int.from_bytes(value[2:4], 'big'):
            out[name] = str(int.from_bytes(value[2:4], 'big'))


def id3_tags(file, out):
    """Read ID3v1 and ordinary ID3v2.2/2.3/2.4 text frames."""
    names = {'TIT2':'title','TT2':'title','TPE1':'artist','TP1':'artist',
             'TALB':'album','TAL':'album','TRCK':'track','TRK':'track'}
    head = file.read(10)
    if len(head)==10 and head[:3]==b'ID3' and head[3] in (2,3,4):
        try:
            ver, flags, size = head[3],head[5],synchsafe(head[6:])
            if size <= MAX_TAG and not (ver==2 and flags & 0x40):
                raw = file.read(size)
                if flags & 0x80 and ver < 4:
                    raw = raw.replace(b'\xff\x00',b'\xff')
                pos = 0
                if flags & 0x40:
                    pos = (4 + int.from_bytes(raw[:4],'big')) if ver==3 else synchsafe(raw[:4])
                header = 6 if ver==2 else 10
                while pos+header <= len(raw):
                    frame = raw[pos:pos+header]
                    key = frame[:3 if ver==2 else 4].decode('ascii','replace')
                    if not re.fullmatch('[A-Z0-9]{3,4}',key):
                        break
                    count = (synchsafe(frame[4:8]) if ver==4 else int.from_bytes(frame[3:6] if ver==2 else frame[4:8],'big'))
                    pos += header
                    if count <= 0 or pos+count > len(raw):
                        break
                    payload = raw[pos:pos+count]
                    if key in names:
                        fmt=frame[9] if ver!=2 else 0
                        if not ((ver==3 and fmt & 0xe0) or (ver==4 and fmt & 0x4c)):
                            if ver==4 and fmt & 1:
                                payload=payload[4:]
                            if ver==4 and (fmt & 2 or flags & 0x80):
                                payload=payload.replace(b'\xff\x00',b'\xff')
                            out[names[key]]=text_frame(payload)
                    pos += count
        except (ValueError, UnicodeError):
            pass
    file.seek(0, os.SEEK_END)
    if file.tell() >= 128:
        file.seek(-128, os.SEEK_END)
        tail=file.read(128)
        if tail[:3]==b'TAG':
            for key, start,end in [('title',3,33),('artist',33,63),('album',63,93)]:
                if not out[key]:
                    out[key]=clean(tail[start:end].decode('latin-1').strip('\0 '))
            if not out['track'] and tail[125]==0 and tail[126]:
                out['track']=str(tail[126])


@contextmanager
def directory(path):
    """Open each component without following links (including replaced mount paths)."""
    fd=os.open('/', DIR_FLAGS)
    try:
        for part in Path(path).parts[1:]:
            next_fd=os.open(part, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd=next_fd
        yield fd
    finally:
        os.close(fd)


@contextmanager
def open_track(root, relative):
    parts=Path(relative).parts
    if not parts or Path(relative).is_absolute() or any(p in ('.','..') for p in parts) or Path(relative).suffix.lower() not in AUDIO_TYPES:
        raise MusicError('Invalid track path.',404)
    with directory(root) as root_fd:
        fd=os.dup(root_fd)
        try:
            for part in parts[:-1]:
                new=os.open(part,DIR_FLAGS,dir_fd=fd)
                os.close(fd)
                fd=new
            audio=os.open(parts[-1],FILE_FLAGS,dir_fd=fd)
            try:
                info=os.fstat(audio)
                if not stat.S_ISREG(info.st_mode):
                    raise MusicError('Track unavailable.',404)
                file=os.fdopen(audio,'rb')
                audio=None
                with file:
                    yield file,info
            finally:
                if audio is not None:
                    os.close(audio)
        finally:
            os.close(fd)


def byte_range(header, size):
    if not header:
        return 0,size-1,False
    m=re.fullmatch(r'bytes=(\d{0,20})-(\d{0,20})',header)
    if not m or not size:
        raise MusicError('Range not satisfiable.',416)
    first,last=m.groups()
    if not first:
        if not last or int(last)==0:
            raise MusicError('Range not satisfiable.',416)
        start=max(0,size-int(last));end=size-1
    else:
        start=int(first);end=min(size-1,int(last)) if last else size-1
    if start>=size or start>end:
        raise MusicError('Range not satisfiable.',416)
    return start,end,True


class Library:
    def __init__(self,state):
        self.state=state
        self.scan_lock=Lock()
        self.dialog_lock=Lock()
        with state.db_session() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS music_roots(id TEXT PRIMARY KEY,path TEXT UNIQUE NOT NULL);
            CREATE TABLE IF NOT EXISTS music_tracks(
                id TEXT PRIMARY KEY, root TEXT NOT NULL REFERENCES music_roots(id) ON DELETE CASCADE,
                relative TEXT NOT NULL, size INTEGER NOT NULL, mtime INTEGER NOT NULL,
                dev INTEGER NOT NULL, ino INTEGER NOT NULL,
                title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, track TEXT NOT NULL,
                favorite INTEGER NOT NULL DEFAULT 0, available INTEGER NOT NULL DEFAULT 1,
                UNIQUE(root,relative));
            CREATE INDEX IF NOT EXISTS music_track_sort ON music_tracks(artist,album,title);
            CREATE TABLE IF NOT EXISTS music_playlists(id TEXT PRIMARY KEY,name TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS music_playlist_tracks(
                playlist TEXT REFERENCES music_playlists(id) ON DELETE CASCADE,
                track TEXT REFERENCES music_tracks(id) ON DELETE CASCADE, position INTEGER NOT NULL,
                PRIMARY KEY(playlist,track));
            """)

    def meta(self):
        with self.state.db_session() as db:
            roots=[dict(r) for r in db.execute('SELECT r.*,count(t.id) AS tracks FROM music_roots r LEFT JOIN music_tracks t ON r.id=t.root GROUP BY r.id ORDER BY r.path')]
            playlists=[dict(r) for r in db.execute('SELECT p.*,count(t.track) AS tracks FROM music_playlists p LEFT JOIN music_playlist_tracks t ON p.id=t.playlist GROUP BY p.id ORDER BY p.name COLLATE NOCASE')]
            count=db.execute('SELECT count(*) FROM music_tracks WHERE available=1').fetchone()[0]
        for r in roots:
            try:
                with directory(r['path']):
                    r['online']=True
            except OSError:
                r['online']=False
        return dict(roots=roots,playlists=playlists,count=count,scanning=self.scan_lock.locked())

    def query(self, params):
        mode=params.get('mode','tracks')
        q=params.get('q','')[:200]
        try:
            page=max(0,min(100_000,int(params.get('page','0'))))
        except ValueError:
            raise MusicError('Invalid page.')
        where=['1=1'];args=[]
        if q:
            # Treat wildcard characters literally.
            pattern='%'+q.replace('!','!!').replace('%','!%').replace('_','!_')+'%'
            where.append("(t.title LIKE ? ESCAPE '!' OR t.artist LIKE ? ESCAPE '!' OR t.album LIKE ? ESCAPE '!')")
            args += [pattern]*3
        join=''
        order='t.artist COLLATE NOCASE,t.album COLLATE NOCASE,CAST(t.track AS INTEGER),t.title COLLATE NOCASE,t.id'
        if mode=='favorites':
            where.append('t.favorite=1')
        elif mode=='playlist':
            join=' JOIN music_playlist_tracks p ON p.track=t.id'
            where.append('p.playlist=?');args.append(params.get('id',''))
            order='p.position,t.id'
        elif mode not in ('tracks','artists','albums'):
            raise MusicError('Invalid music view.')
        if 'artist' in params:
            where.append('t.artist=?');args.append(params['artist'][:500])
        if 'album' in params:
            where.append('t.album=? COLLATE NOCASE');args.append(params['album'][:500])
            if mode!='playlist':  # one album may hold several artists
                order='CAST(t.track AS INTEGER),t.artist COLLATE NOCASE,t.title COLLATE NOCASE,t.id'
        collection=params.get('collection')=='1' and mode not in ('artists','albums')
        if collection:where.append('t.available=1')
        limit=QUEUE_LIMIT if collection else PAGE_SIZE
        if collection:page=0
        clause=' FROM music_tracks t'+join+' WHERE '+' AND '.join(where)
        with self.state.db_session() as db:
            if mode in ('artists','albums'):
                key='artist' if mode=='artists' else 'album'
                columns='t.artist' if mode=='artists' else "t.album,CASE WHEN count(DISTINCT t.artist)>1 THEN 'Various artists' ELSE min(t.artist) END AS artist"
                group=' GROUP BY t.'+key+('' if mode=='artists' else ' COLLATE NOCASE')
                sub='SELECT '+columns+',count(*) AS tracks'+clause+group
                total=db.execute('SELECT count(*) FROM ('+sub+')',args).fetchone()[0]
                items=[dict(r) for r in db.execute(sub+' ORDER BY t.'+key+' COLLATE NOCASE LIMIT ? OFFSET ?',args+[limit,page*limit])]
            else:
                total=db.execute('SELECT count(*)'+clause,args).fetchone()[0]
                items=[dict(r) for r in db.execute('SELECT t.id,t.title,t.artist,t.album,t.track,t.favorite,t.available'+clause+' ORDER BY '+order+' LIMIT ? OFFSET ?',args+[limit,page*limit])]
        return dict(items=items,total=total,page=page,page_size=limit)

    def scan(self):
        if not self.scan_lock.acquire(False):
            raise MusicError('A library scan is already running.',409)
        results=[]
        try:
            with self.state.db_session() as db:
                roots=[dict(r) for r in db.execute('SELECT * FROM music_roots')]
            for root in roots:
                stats=dict(id=root['id'],path=root['path'],added=0,updated=0,unchanged=0,missing=0,errors=0)
                seen=set()
                try:
                    with directory(root['path']) as fd, self.state.db_session() as db:
                        root_id=root['id']
                        count=db.execute('SELECT count(*) FROM music_tracks').fetchone()[0]
                        def on_error(_):
                            stats['errors']+=1
                        examined=0
                        for path,dirs,files,dir_fd in os.fwalk('.',dir_fd=fd,follow_symlinks=False,onerror=on_error):
                            examined+=len(files)+len(dirs)+1
                            if examined>MAX_SCAN_ENTRIES:
                                stats['errors']+=1
                                stats['message']='Scan entry limit reached; choose smaller music folders.'
                                break
                            # Do not let link directories or filesystem loops escape this tree.
                            dirs[:]=[d for d in dirs if not os.path.islink(os.path.join(root['path'],path,d))]
                            for name in files:
                                if Path(name).suffix.lower() not in AUDIO_TYPES:
                                    continue
                                rel=os.path.normpath(os.path.join(path,name))
                                if rel in seen:
                                    continue
                                try:
                                    info=os.stat(name,dir_fd=dir_fd,follow_symlinks=False)
                                    if not stat.S_ISREG(info.st_mode):
                                        continue
                                    # Ignore names that cannot safely round-trip through SQLite/JSON.
                                    rel.encode('utf-8')
                                    seen.add(rel)
                                    old=db.execute('SELECT id,size,mtime,dev,ino,available FROM music_tracks WHERE root=? AND relative=?',(root_id,rel)).fetchone()
                                    signature=(info.st_size,info.st_mtime_ns,info.st_dev,info.st_ino)
                                    if old and tuple(old)[1:5]==signature:
                                        if not old['available']:
                                            db.execute('UPDATE music_tracks SET available=1 WHERE id=?',(old['id'],))
                                        stats['unchanged']+=1
                                        continue
                                    if not old and count>=MAX_TRACKS:
                                        stats['errors']+=1
                                        stats['message']='Library size limit reached.'
                                        continue
                                    with os.fdopen(os.open(name,FILE_FLAGS,dir_fd=dir_fd),'rb') as file:
                                        after=os.fstat(file.fileno())
                                        if not stat.S_ISREG(after.st_mode) or (after.st_dev,after.st_ino)!=(info.st_dev,info.st_ino):
                                            raise OSError('File changed during scan')
                                        meta=tags(file,name)
                                    db.execute("""INSERT INTO music_tracks(id,root,relative,size,mtime,dev,ino,title,artist,album,track)
                                        VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(root,relative) DO UPDATE SET
                                        size=excluded.size,mtime=excluded.mtime,dev=excluded.dev,ino=excluded.ino,
                                        title=excluded.title,artist=excluded.artist,album=excluded.album,track=excluded.track,available=1""",
                                        (uuid.uuid4().hex,root_id,rel,*signature,meta['title'],meta['artist'],meta['album'],meta['track']))
                                    if old:stats['updated']+=1
                                    else:stats['added']+=1;count+=1
                                    if (stats['added']+stats['updated'])%100==0:
                                        db.commit()
                                except (OSError,UnicodeError):
                                    stats['errors']+=1
                            db.commit()
                        if not stats['errors']:
                            for row in db.execute('SELECT id,relative FROM music_tracks WHERE root=? AND available=1',(root_id,)).fetchall():
                                if row['relative'] not in seen:
                                    db.execute('UPDATE music_tracks SET available=0 WHERE id=?',(row['id'],))
                                    stats['missing']+=1
                except (OSError,MusicError,RecursionError) as exc:
                    stats['errors']+=1
                    stats['message']='Folder unavailable; existing index kept.' if isinstance(exc,OSError) else str(exc)
                results.append(stats)
            return dict(results=results)
        finally:
            self.scan_lock.release()

    def pick_folder(self):
        """Ask on the desktop for a folder; an empty path means the user cancelled."""
        unavailable='Folder dialog unavailable. Type the path instead.'
        if not self.dialog_lock.acquire(False):
            raise MusicError('A folder dialog is already open.',409)
        try:
            done=subprocess.run(['kdialog','--getexistingdirectory',str(Path.home()),'--title','Choose a music folder'],
                stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=300,text=True)
        except subprocess.TimeoutExpired:
            return {'path':''}
        except (OSError,UnicodeError):
            raise MusicError(unavailable,503) from None
        finally:
            self.dialog_lock.release()
        if done.returncode not in (0,1):  # 1 is Cancel
            raise MusicError(unavailable,503)
        return {'path':done.stdout.rstrip('\n') if done.returncode==0 else ''}

    def change(self,data):
        if not isinstance(data,dict):
            raise MusicError('Expected an object.')
        op=data.get('op')
        if op=='scan':
            return self.scan()
        if op=='pick_folder':
            return self.pick_folder()
        if op in ('add_root','remove_root'):
            if not self.scan_lock.acquire(False):
                raise MusicError('Wait for the library scan to finish.',409)
            try:
                with self.state.db_session() as db:
                    if op=='add_root':
                        raw=data.get('path')
                        if not isinstance(raw,str) or not raw.strip() or len(raw)>4096 or '\0' in raw:
                            raise MusicError('Enter an absolute music folder path.')
                        try:raw.encode('utf-8')
                        except UnicodeError:raise MusicError('Invalid folder path.') from None
                        path=Path(raw.strip()).expanduser()
                        if not path.is_absolute():
                            raise MusicError('Enter an absolute music folder path.')
                        try:
                            path=path.resolve(strict=True)
                            if path==Path('/'):
                                raise MusicError('Choose a music folder instead of the filesystem root.')
                            with directory(str(path)):
                                pass
                        except (OSError,RuntimeError,ValueError) as exc:
                            if isinstance(exc,MusicError):raise
                            raise MusicError('Folder unavailable. Check the path and mount.') from None
                        roots=[Path(r[0]) for r in db.execute('SELECT path FROM music_roots')]
                        if len(roots)>=32:
                            raise MusicError('Up to 32 music folders are supported.')
                        if any(path==r or path in r.parents or r in path.parents for r in roots):
                            raise MusicError('This folder overlaps an existing music folder.')
                        db.execute('INSERT INTO music_roots VALUES(?,?)',(uuid.uuid4().hex,str(path)))
                    else:
                        ident=self.ident(data.get('id'))
                        db.execute('DELETE FROM music_roots WHERE id=?',(ident,))
                return self.meta()
            finally:
                self.scan_lock.release()
        with self.state.db_session() as db:
            db.execute('BEGIN IMMEDIATE')
            if op=='favorite':
                ident=self.ident(data.get('id'))
                if type(data.get('value')) is not bool:
                    raise MusicError('Invalid favorite value.')
                if not db.execute('UPDATE music_tracks SET favorite=? WHERE id=?',(int(data['value']),ident)).rowcount:
                    raise MusicError('Track not found.',404)
            elif op=='create_playlist':
                name=self.name(data.get('name'))
                if db.execute('SELECT count(*) FROM music_playlists').fetchone()[0]>=200:
                    raise MusicError('Playlist limit reached.')
                ident=uuid.uuid4().hex
                db.execute('INSERT INTO music_playlists VALUES(?,?)',(ident,name))
                return {'id':ident}
            elif op in ('rename_playlist','delete_playlist','playlist_add_album','playlist_add','playlist_remove','playlist_move'):
                playlist=self.ident(data.get('playlist'))
                if not db.execute('SELECT 1 FROM music_playlists WHERE id=?',(playlist,)).fetchone():
                    raise MusicError('Playlist not found.',404)
                if op=='rename_playlist':
                    db.execute('UPDATE music_playlists SET name=? WHERE id=?',(self.name(data.get('name')),playlist))
                elif op=='delete_playlist':
                    db.execute('DELETE FROM music_playlists WHERE id=?',(playlist,))
                elif op=='playlist_add_album':
                    return {'added':self.add_album(db,playlist,data.get('album'))}
                else:
                    track=self.ident(data.get('id'))
                    if op=='playlist_add':
                        if not db.execute('SELECT 1 FROM music_tracks WHERE id=?',(track,)).fetchone():
                            raise MusicError('Track not found.',404)
                        n=db.execute('SELECT count(*) FROM music_playlist_tracks WHERE playlist=?',(playlist,)).fetchone()[0]
                        if n>=2000:
                            raise MusicError('Playlist limit reached.')
                        db.execute('INSERT OR IGNORE INTO music_playlist_tracks SELECT ?,?,coalesce(max(position),0)+1 FROM music_playlist_tracks WHERE playlist=?',(playlist,track,playlist))
                    elif op=='playlist_remove':
                        db.execute('DELETE FROM music_playlist_tracks WHERE playlist=? AND track=?',(playlist,track))
                    else:
                        direction=data.get('direction')
                        if direction not in ('up','down'):
                            raise MusicError('Invalid direction.')
                        rows=db.execute('SELECT track,position FROM music_playlist_tracks WHERE playlist=? ORDER BY position,track',(playlist,)).fetchall()
                        index=next((i for i,r in enumerate(rows) if r['track']==track),-1)
                        j=index+(-1 if direction=='up' else 1)
                        if index>=0 and 0<=j<len(rows):
                            db.execute('UPDATE music_playlist_tracks SET position=? WHERE playlist=? AND track=?',(rows[j]['position'],playlist,track))
                            db.execute('UPDATE music_playlist_tracks SET position=? WHERE playlist=? AND track=?',(rows[index]['position'],playlist,rows[j]['track']))
            else:
                raise MusicError('Unknown music action.')
        return {'ok':True}

    @staticmethod
    def add_album(db,playlist,album):
        """Append an album in track order, skipping what the playlist already holds."""
        tracks=[] if not isinstance(album,str) else db.execute(
            'SELECT id FROM music_tracks WHERE album=? COLLATE NOCASE AND available=1 '
            'ORDER BY CAST(track AS INTEGER),artist COLLATE NOCASE,title COLLATE NOCASE,id',(album[:500],)).fetchall()
        if not tracks:
            raise MusicError('Album not found.',404)
        held={r[0] for r in db.execute('SELECT track FROM music_playlist_tracks WHERE playlist=?',(playlist,))}
        new=[t[0] for t in tracks if t[0] not in held]
        if len(held)+len(new)>QUEUE_LIMIT:
            raise MusicError('Playlist limit reached.')
        last=db.execute('SELECT coalesce(max(position),0) FROM music_playlist_tracks WHERE playlist=?',(playlist,)).fetchone()[0]
        db.executemany('INSERT INTO music_playlist_tracks VALUES(?,?,?)',[(playlist,t,last+n) for n,t in enumerate(new,1)])
        return len(new)

    @staticmethod
    def ident(value):
        if not isinstance(value,str) or not re.fullmatch('[0-9a-f]{32}',value):
            raise MusicError('Invalid ID.')
        return value

    @staticmethod
    def name(value):
        if not isinstance(value,str) or not value.strip() or len(value)>120:
            raise MusicError('Enter a playlist name (1–120 characters).')
        return value.strip()

    @contextmanager
    def stream(self,ident):
        self.ident(ident)
        with self.state.db_session() as db:
            track=db.execute('SELECT t.relative,t.available,r.path FROM music_tracks t JOIN music_roots r ON t.root=r.id WHERE t.id=?',(ident,)).fetchone()
        if not track or not track['available']:
            raise MusicError('Track unavailable. Refresh the music library.',404)
        try:
            with open_track(track['path'],track['relative']) as (file,info):
                yield file,info,AUDIO_TYPES[Path(track['relative']).suffix.lower()]
        except OSError:
            raise MusicError('Track or music folder unavailable.',404) from None

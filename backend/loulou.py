"""Local LouLou journal. No network or model access."""
import csv
import io
import math
import time
import uuid
from datetime import date, datetime, timedelta

KINDS = ('walk', 'meal', 'mood', 'weight', 'vet')


class TrackerError(ValueError):
    pass


def day(value):
    try:
        if not isinstance(value, str) or len(value) != 10:
            raise ValueError()
        parsed = date.fromisoformat(value)
        if not date(1900,1,7) <= parsed <= date(9999,12,30):
            raise ValueError()
        return parsed
    except (ValueError, TypeError):
        raise TrackerError('Choose a valid date.') from None


def moment(value):
    try:
        if not isinstance(value, str) or len(value) != 16:
            raise ValueError()
        parsed = datetime.strptime(value, '%Y-%m-%dT%H:%M')
        return parsed.strftime('%Y-%m-%dT%H:%M')
    except (ValueError, TypeError):
        raise TrackerError('Choose a valid date and time.') from None


def number(value, lower, upper, whole=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not lower <= value <= upper or not math.isfinite(value) or (whole and int(value) != value):
        raise TrackerError('Enter a valid quantity.')
    return int(value) if whole else round(value, 2)


def schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS loulou_entries (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, moment TEXT NOT NULL,
        value REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
        started REAL, done INTEGER NOT NULL DEFAULT 0)""")
    db.execute('CREATE INDEX IF NOT EXISTS loulou_date ON loulou_entries(moment,kind)')
    db.execute("CREATE UNIQUE INDEX IF NOT EXISTS loulou_active ON loulou_entries(kind) WHERE started IS NOT NULL")
    db.execute("CREATE UNIQUE INDEX IF NOT EXISTS loulou_mood ON loulou_entries(substr(moment,1,10)) WHERE kind='mood'")


def read(state, selected):
    end = day(selected)
    start = end - timedelta(days=6)
    with state.db_session() as db:
        schema(db)
        entries = [dict(r) for r in db.execute('SELECT * FROM loulou_entries WHERE moment>=? AND moment<? ORDER BY moment DESC,id LIMIT 2001', (str(start), str(end + timedelta(days=1))))]
        active = db.execute('SELECT * FROM loulou_entries WHERE started IS NOT NULL').fetchone()
        weights = [dict(r) for r in db.execute("SELECT * FROM loulou_entries WHERE kind='weight' AND moment<? ORDER BY moment DESC,id LIMIT 30", (str(end + timedelta(days=1)),))]
        reminders = [dict(r) for r in db.execute("SELECT * FROM loulou_entries WHERE kind='vet' AND done=0 ORDER BY moment LIMIT 100")]
        totals = dict(db.execute("SELECT kind, SUM(value) FROM loulou_entries WHERE moment>=? AND moment<? AND started IS NULL GROUP BY kind", (str(end), str(end + timedelta(days=1)))).fetchall())
        count = db.execute("SELECT count(*) FROM loulou_entries WHERE kind='walk' AND started IS NULL AND moment>=? AND moment<?", (str(end), str(end + timedelta(days=1)))).fetchone()[0]
    return dict(entries=entries[:2000], truncated=len(entries)>2000, active=dict(active) if active else None, weights=weights, reminders=reminders, totals=totals, walks=count)


def change(state, data):
    if not isinstance(data, dict):
        raise TrackerError('Expected an object.')
    op = data.get('op')
    with state.db_session() as db:
        schema(db)
        db.execute('BEGIN IMMEDIATE')
        if op == 'start':
            if db.execute('SELECT 1 FROM loulou_entries WHERE started IS NOT NULL').fetchone():
                raise TrackerError('A walk is already running.')
            db.execute("INSERT INTO loulou_entries(id,kind,moment,started) VALUES(?,'walk',?,?)", (uuid.uuid4().hex, moment(data.get('moment')), time.time()))
        elif op == 'end':
            active = db.execute('SELECT id,started FROM loulou_entries WHERE started IS NOT NULL').fetchone()
            if not active:
                raise TrackerError('No walk is running.')
            db.execute('UPDATE loulou_entries SET value=?,started=NULL WHERE id=?', (max(1, round(time.time()-active['started'])), active['id']))
        elif op in ('save', 'delete', 'done'):
            entry_id = data.get('id')
            old = db.execute('SELECT * FROM loulou_entries WHERE id=?', (entry_id,)).fetchone() if isinstance(entry_id,str) and entry_id else None
            if entry_id and not old:
                raise TrackerError('Entry no longer exists.')
            if old and old['started'] is not None:
                raise TrackerError('End the walk first.')
            if op == 'delete' and old:
                db.execute('DELETE FROM loulou_entries WHERE id=?', (entry_id,))
            elif op == 'done' and old and old['kind']=='vet':
                db.execute('UPDATE loulou_entries SET done=? WHERE id=?', (0 if old['done'] else 1, entry_id))
            elif op == 'save':
                kind = data.get('kind')
                if kind not in KINDS or (old and old['kind'] != kind):
                    raise TrackerError('Invalid entry type.')
                when = moment(data.get('moment'))
                note = data.get('note', '')
                if not isinstance(note,str) or len(note)>2000:
                    raise TrackerError('Notes must be 2,000 characters or fewer.')
                if kind=='vet' and not note.strip():
                    raise TrackerError('Enter an appointment or reminder title.')
                bounds = {'walk':(1,604800,True),'meal':(0.01,100000,False),'mood':(1,5,True),'weight':(0.01,1000,False)}
                value = 0 if kind=='vet' else number(data.get('value'), *bounds[kind])
                if kind=='mood':
                    other = db.execute("SELECT id FROM loulou_entries WHERE kind='mood' AND substr(moment,1,10)=?", (when[:10],)).fetchone()
                    if other and old and other['id'] != entry_id:
                        raise TrackerError('A mood entry already exists for that day.')
                    if other:
                        entry_id = other['id']
                if entry_id:
                    db.execute('UPDATE loulou_entries SET moment=?,value=?,note=? WHERE id=?', (when,value,note,entry_id))
                else:
                    db.execute('INSERT INTO loulou_entries(id,kind,moment,value,note) VALUES(?,?,?,?,?)', (uuid.uuid4().hex,kind,when,value,note))
            else:
                raise TrackerError('Invalid action.')
        else:
            raise TrackerError('Invalid action.')
    return {'ok': True}


def export_csv(state):
    output = io.StringIO(newline='')
    writer = csv.writer(output)
    writer.writerow(['id','type','local_datetime','value','unit','note','completed','active'])
    with state.db_session() as db:
        schema(db)
        for r in db.execute('SELECT * FROM loulou_entries ORDER BY moment,id'):
            note = r['note']
            if note.lstrip().startswith(('=', '+', '-', '@')) or note.startswith(('\t','\r','\n')):
                note = "'" + note
            writer.writerow([r['id'],r['kind'],r['moment'],r['value'],{'walk':'seconds','meal':'g','mood':'/5','weight':'kg','vet':''}[r['kind']],note,r['done'],int(r['started'] is not None)])
    return output.getvalue().encode('utf-8-sig')

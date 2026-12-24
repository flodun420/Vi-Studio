"""Bounded local search across Studio's SQLite records."""
import unicodedata


def fold(text):
    """Ignore case and accents; SQLite's lower() only handles ASCII."""
    return ''.join(c for c in unicodedata.normalize('NFKD',str(text or '').casefold()) if not unicodedata.combining(c))


def search(state, query):
    q=fold(query.strip()[:120])
    if len(q)<2:
        return []
    results=[]
    with state.db_session() as db:
        db.create_function('vi_fold',1,fold,deterministic=True)
        tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        sources=[
            ('Conversation','chats','id','title','title'),
            ('Project','projects','id','name','name'),
            ('Document','writer_notes','id','title','title || char(10) || coalesce(body,\'\')'),
            ('Task','planner_items','id','title','title || char(10) || notes'),
            ('Music','music_tracks','id','title',"title || ' ' || artist || ' ' || album"),
        ]
        for kind,table,ident,title,body in sources:
            if table not in tables: continue
            match=f"instr(vi_fold({body}),:q)>0"
            condition=order=''
            if table=='chats':
                if 'messages' in tables:
                    match=f"({match} OR EXISTS(SELECT 1 FROM messages WHERE chat_id=chats.id AND instr(vi_fold(content),:q)>0))"
                order=' ORDER BY updated_at DESC'
            if table=='planner_items': condition=" AND deleted=0"
            if table=='writer_notes' and 'writer_trash' in tables:
                condition=" AND id NOT IN (SELECT id FROM writer_trash)"
            sql=f"SELECT {ident} AS id,{title} AS title,substr({body},1,500) AS snippet FROM {table} WHERE {match}{condition}{order} LIMIT 30"
            for row in db.execute(sql,{'q':q}):
                label='Event' if kind=='Task' and db.execute("SELECT kind FROM planner_items WHERE id=?",(row['id'],)).fetchone()[0]=='event' else kind
                if kind=='Document' and 'writer_location' in tables:
                    linked=db.execute("SELECT 1 FROM writer_location WHERE note=?",(row['id'],)).fetchone()
                    if not linked: label='Quick Note'
                results.append(dict(row,kind=label))
    return results

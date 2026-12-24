import tempfile
import unittest
import unicodedata
from backend.app import StudioState
from backend.global_search import search
from backend import planner


class SearchTests(unittest.TestCase):
    def setUp(self):
        root=tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.state=StudioState(root.name)

    def chat(self,ident,title,*messages):
        with self.state.db_session() as db:
            db.execute("INSERT INTO chats(id,title,project_id,created_at,updated_at) VALUES(?,?,'personal','2026-01-01','2026-01-01')",(ident,title))
            for text in messages:
                db.execute("INSERT INTO messages(chat_id,role,content,created_at) VALUES(?,'user',?,'2026-01-01')",(ident,text))

    def test_planner_and_project(self):
        self.state.create_project('Orchard')
        planner.change(self.state,dict(op='save',kind='task',title='Orchard task'))
        results=search(self.state,'Orchard')
        self.assertEqual({r['kind'] for r in results},{'Project','Task'})
        self.assertEqual(search(self.state,"' OR 1=1 --"),[])

    def test_accents_and_case_are_ignored(self):
        self.state.create_project('Épée')
        planner.change(self.state,dict(op='save',kind='task',title='Forge',notes=unicodedata.normalize('NFD','une ÉPÉE')))
        for query in ('épée','epee','EPEE','Épée'):
            self.assertEqual({r['title'] for r in search(self.state,query)},{'Épée','Forge'},query)

    def test_conversation_messages_are_searched(self):
        self.chat('c1','Quest notes','Où est mon épée ?','Cette épée est perdue.')
        self.chat('c2','Recipes','Soup')
        results=search(self.state,'epee')
        self.assertEqual([(r['kind'],r['id'],r['title']) for r in results],[('Conversation','c1','Quest notes')])
        self.assertEqual([r['id'] for r in search(self.state,'recipes')],['c2'])


class PlannerItemTests(unittest.TestCase):
    setUp=SearchTests.setUp

    def save(self,**fields):
        return planner.change(self.state,dict(fields,op='save'))['id']

    def test_one_item_is_read_by_id(self):
        ident=self.save(kind='task',title='Forge')
        item=planner.read(self.state,dict(mode='item',id=ident))['item']
        self.assertEqual((item['id'],item['title'],item['kind']),(ident,'Forge','task'))

    def test_recurring_event_points_at_its_next_occurrence(self):
        ident=self.save(kind='event',title='Drill',start='2026-01-05T09:00',end='2026-01-05T10:00',repeat='weekly')
        item=planner.read(self.state,dict(mode='item',id=ident,day='2026-01-13'))['item']
        self.assertEqual((item['start'],item['occurrence_start']),('2026-01-05T09:00','2026-01-19T09:00'))

    def test_missing_item_fails(self):
        with self.assertRaises(planner.PlannerError):
            planner.read(self.state,dict(mode='item',id='nope'))

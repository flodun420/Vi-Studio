import tempfile
import unittest
from backend.app import StudioState
from backend.global_search import search
from backend import planner


class SearchTests(unittest.TestCase):
    def test_planner_and_project(self):
        with tempfile.TemporaryDirectory() as root:
            state=StudioState(root)
            state.create_project('Orchard')
            planner.change(state,dict(op='save',kind='task',title='Orchard task'))
            results=search(state,'Orchard')
            self.assertEqual({r['kind'] for r in results},{'Project','Task'})
            self.assertEqual(search(state,"' OR 1=1 --"),[])

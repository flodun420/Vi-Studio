import tempfile
import unittest
from datetime import datetime
from unittest.mock import patch
from backend.app import StudioState
from backend import planner


class PlannerTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.state=StudioState(self.temp.name)

    def change(self,**params):
        return planner.change(self.state,params)

    def save(self,**params):
        return self.change(**dict(dict(op='save',kind='task',title='Task'),**params))['id']

    def event(self,**params):
        return self.save(**dict(dict(kind='event',title='Meeting',start='2026-12-21T09:00',end='2026-12-21T10:00'),**params))

    def read(self,mode='tasks',**params):
        return planner.read(self.state,dict(day='2026-12-21',mode=mode,**params))

    def test_tasks_project_subtasks_history_archive_and_restart(self):
        p=self.state.create_project('Work')
        ident=self.save(title='<b>Task</b>',project='assistant:'+p['id'],category='Work',due='2026-12-21',priority='high')
        self.change(op='step_add',id=ident,title='Prepare')
        data=self.read()
        row=data['items'][0]
        self.assertEqual(row['title'],'<b>Task</b>')
        step=row['steps'][0]['id']
        self.change(op='step_done',id=ident,step=step,done=True)
        self.change(op='complete',id=ident,done=True)
        self.assertFalse(self.read()['items'])
        self.assertEqual(self.read(status='done')['items'][0]['steps'][0]['done'],1)
        self.change(op='archive',id=ident)
        self.assertFalse(self.read(status='done')['items'])
        self.state=StudioState(self.temp.name)
        self.assertEqual(self.read(status='archived')['items'][0]['id'],ident)
        self.change(op='restore',id=ident)
        self.change(op='complete',id=ident,done=False)
        self.assertEqual(self.read()['items'][0]['project'],'assistant:'+p['id'])
        self.assertEqual(self.read('history')['history'][0]['action'],'Reopened')
        self.assertEqual(self.read('summary')['due'],1)

    def test_calendar_lists_dated_tasks_of_the_period(self):
        def task(title,due):
            return self.change(op='save',kind='task',title=title,due=due)['id']
        task('Inside','2026-12-23');task('Before','2026-12-21');task('After','2026-12-25');task('Undated','')
        gone=task('Archived','2026-12-23')
        self.change(op='archive',id=gone)
        data=self.read('calendar',start='2026-12-22',end='2026-12-25')
        self.assertEqual([t['title'] for t in data['tasks']],['Inside'])

    def test_repeat_and_overlap(self):
        self.event(start='2026-12-21T23:00',end='2026-12-22T01:00',repeat='weekly',until_day='2026-12-28')
        self.event(start='2026-01-31T00:00',end='2026-02-01T00:00',repeat='monthly',all_day=True)
        events=self.read('calendar',start='2026-12-22',end='2027-01-02')['events']
        self.assertEqual([r['occurrence_start'] for r in events],['2026-12-21T23:00','2026-12-28T23:00','2026-12-31T00:00'])
        self.assertEqual(self.read('calendar',start='2026-02-01',end='2026-03-01')['events'],[])

    def test_reminder_and_validation(self):
        self.event(reminder=15)
        with patch('backend.planner.datetime', wraps=datetime) as clock:
            clock.now.return_value=datetime(2026,12,21,8,50)
            self.assertEqual(len(self.read('summary')['reminders']),1)
        for data in [dict(kind='task',priority='urgent'),dict(project='writer:missing'),dict(due='2026-02-30'),dict(kind='event',start='2026-12-21T11:00',end='2026-12-21T10:00'),dict(title='x'*201)]:
            with self.assertRaises(planner.PlannerError):
                self.save(**data)
        with self.assertRaises(planner.PlannerError):
            self.read('calendar',start='2026-01-01',end='2026-12-31')
        self.assertEqual(self.read()['items'],[])

    def test_ics_roundtrip_and_atomic_unsupported(self):
        self.event(title='Événement, test; '+('é'*100),notes='First\nSecond',repeat='daily',until_day='2026-12-22',reminder=30)
        raw=planner.export_calendar(self.state).decode()
        self.assertIn('RRULE:FREQ=DAILY',raw)
        self.assertTrue(all(len(line.encode())<=75 for line in raw.splitlines()))
        self.assertEqual(self.change(op='import',ics=raw)['skipped'],1)
        with tempfile.TemporaryDirectory() as d:
            other=StudioState(d)
            self.assertEqual(planner.change(other,dict(op='import',ics=raw))['added'],1)
            events=planner.read(other,dict(mode='calendar',day='2026-12-21',start='2026-12-21',end='2026-12-24'))['events']
            self.assertEqual(len(events),2)
            self.assertEqual(events[0]['notes'],'First\nSecond')
            self.assertEqual(events[0]['reminder'],30)
        invalid=raw.replace('FREQ=DAILY','FREQ=YEARLY').replace('@vi-studio.local','@other.local')
        with self.assertRaises(planner.PlannerError):
            self.change(op='import',ics=invalid)
        self.assertEqual(self.read('calendar',start='2026-12-21',end='2026-12-24')['events'][0]['title'],'Événement, test; '+('é'*100))

    def test_writer_project_and_invalid_cross_task_step(self):
        with self.state.db_session() as db:
            db.execute('CREATE TABLE writer_nodes(id TEXT PRIMARY KEY,parent TEXT,name TEXT,kind TEXT)')
            db.execute("INSERT INTO writer_nodes VALUES('p',NULL,'Novel','Blank')")
        one=self.save(project='writer:p')
        two=self.save(title='Other')
        self.change(op='step_add',id=one,title='Part')
        step=next(x for x in self.read()['items'] if x['id']==one)['steps'][0]['id']
        with self.assertRaises(planner.PlannerError):
            self.change(op='step_done',id=two,step=step,done=True)

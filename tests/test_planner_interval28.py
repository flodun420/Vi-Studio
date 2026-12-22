import tempfile
import unittest
from backend.app import StudioState
from backend import planner


class PlannerIntervalTests(unittest.TestCase):
    def test_weekly_interval_and_ics(self):
        with tempfile.TemporaryDirectory() as root:
            state = StudioState(root)
            planner.change(state, dict(op='save', kind='event', title='Every two weeks',
                start='2026-12-21T09:00', end='2026-12-21T10:00',
                repeat='weekly', repeat_interval=2))
            params = dict(mode='calendar', day='2026-12-21', start='2026-12-21', end='2027-01-20')
            result = planner.read(state, params)
            self.assertEqual([x['occurrence_start'] for x in result['events']],
                             ['2026-12-21T09:00', '2027-01-04T09:00', '2027-01-18T09:00'])
            raw = planner.export_calendar(state).decode('utf-8')
            self.assertIn('FREQ=WEEKLY;INTERVAL=2', raw)
            with tempfile.TemporaryDirectory() as other:
                copy = StudioState(other)
                planner.change(copy, dict(op='import', ics=raw))
                self.assertEqual(len(planner.read(copy, params)['events']), 3)

    def test_skip_occurrence_and_import_export(self):
        with tempfile.TemporaryDirectory() as root:
            state = StudioState(root)
            ident=planner.change(state, dict(op='save', kind='event', title='Appointment',
                start='2026-12-21T09:00', end='2026-12-21T10:00',
                repeat='weekly'))['id']
            planner.change(state, dict(op='skip_occurrence', id=ident, occurrence='2026-12-28T09:00'))
            params=dict(mode='calendar', day='2026-12-21', start='2026-12-21', end='2027-01-06')
            starts=[x['occurrence_start'] for x in planner.read(state,params)['events']]
            self.assertEqual(starts,['2026-12-21T09:00','2027-01-04T09:00'])
            raw=planner.export_calendar(state).decode('utf-8')
            self.assertIn('EXDATE:20261228T090000',raw)
            with tempfile.TemporaryDirectory() as other:
                copy=StudioState(other)
                planner.change(copy,dict(op='import',ics=raw))
                self.assertEqual([x['occurrence_start'] for x in planner.read(copy,params)['events']],starts)

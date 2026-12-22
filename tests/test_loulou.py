import tempfile
import unittest
from unittest.mock import patch
from backend.app import StudioState
from backend import loulou


class LouLouTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.state = StudioState(self.temp.name)
        self.when = '2026-12-21T12:00'

    def save(self, kind, value=0, note='', **extra):
        return loulou.change(self.state, dict(op='save', kind=kind, value=value, note=note, moment=self.when, **extra))

    def test_timer_persists_and_prevents_duplicates(self):
        with patch('backend.loulou.time.time', return_value=1000):
            loulou.change(self.state, dict(op='start', moment=self.when))
        self.state = StudioState(self.temp.name)
        self.assertIsNotNone(loulou.read(self.state, self.when[:10])['active'])
        with self.assertRaises(loulou.TrackerError):
            loulou.change(self.state, dict(op='start', moment=self.when))
        with patch('backend.loulou.time.time', return_value=1300):
            loulou.change(self.state, dict(op='end'))
        result = loulou.read(self.state, self.when[:10])
        self.assertEqual(result['totals']['walk'], 300)
        self.assertEqual(result['walks'], 1)
        self.assertIsNone(result['active'])

    def test_journal_edit_mood_reminders_and_csv(self):
        self.save('meal', 100)
        self.save('mood', 4, 'Good')
        self.save('mood', 5, 'Great')
        self.save('weight', 12.5)
        self.save('vet', note='=reminder')
        result = loulou.read(self.state, self.when[:10])
        self.assertEqual(result['totals']['mood'], 5)
        meal = next(e for e in result['entries'] if e['kind']=='meal')
        self.save('meal', 120, id=meal['id'])
        reminder = result['reminders'][0]
        self.assertIn(b"'=reminder", loulou.export_csv(self.state))
        loulou.change(self.state, dict(op='done', id=reminder['id']))
        self.assertFalse(loulou.read(self.state, self.when[:10])['reminders'])
        loulou.change(self.state, dict(op='delete', id=meal['id']))
        self.assertNotIn('meal', loulou.read(self.state, self.when[:10])['totals'])

    def test_reject_invalid_entries(self):
        for kind, value in [('walk',-1),('mood',6),('meal',float('nan')),('weight',True)]:
            with self.assertRaises(loulou.TrackerError):
                self.save(kind,value)
        with self.assertRaises(loulou.TrackerError):
            loulou.read(self.state, '9999-12-31')

import struct
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.request import Request, urlopen

from backend import music, voice_commands
from backend.app import Handler, StudioServer, StudioState


def flac(path, title='', artist='', album='', track=''):
    comments = [f'{k}={v}'.encode() for k, v in
                (('TITLE', title), ('artist', artist), ('Album', album), ('TRACKNUMBER', track)) if v]
    body = struct.pack('<I', 4) + b'test' + struct.pack('<I', len(comments))
    body += b''.join(struct.pack('<I', len(c)) + c for c in comments)
    info = b'\x00' + (34).to_bytes(3, 'big') + bytes(34)
    vorbis = b'\x84' + len(body).to_bytes(3, 'big') + body
    path.write_bytes(b'fLaC' + info + vorbis + b'\xff\xf8' + bytes(64))


def atom(kind, payload):
    return struct.pack('>I', 8 + len(payload)) + kind + payload


def mp4(path, title='', artist='', album='', track=0):
    def data(value, code=1):
        return atom(b'data', struct.pack('>II', code, 0) + value)
    items = b''.join(atom(key, data(value.encode())) for key, value in
                     ((b'\xa9nam', title), (b'\xa9ART', artist), (b'\xa9alb', album)) if value)
    if track:
        items += atom(b'trkn', data(struct.pack('>HHHH', 0, track, 12, 0), 0))
    meta = atom(b'meta', bytes(4) + atom(b'ilst', items))
    # Real files often store the audio before the tags.
    path.write_bytes(atom(b'ftyp', b'M4A \0\0\0\0') + atom(b'mdat', bytes(4096))
                     + atom(b'moov', atom(b'udta', meta)))


class Base(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        home = Path(temp.name)
        self.root = home / 'Music'
        self.root.mkdir()
        self.state = StudioState(home / 'db')
        self.lib = self.state.music
        self.lib.change({'op': 'add_root', 'path': str(self.root)})

    def scan(self):
        self.lib.scan()
        return {t['title']: t for t in self.lib.query({})['items']}


class FormatTests(Base):
    def test_flac_tags_are_read(self):
        flac(self.root / 'a.flac', 'Été', 'Flac artist', 'Flac album', '7')
        track = self.scan()['Été']
        self.assertEqual((track['artist'], track['album'], track['track']), ('Flac artist', 'Flac album', '7'))

    def test_mp4_and_m4a_tags_are_read(self):
        mp4(self.root / 'b.mp4', 'Video song', 'Mp4 artist', 'Mp4 album', 3)
        mp4(self.root / 'c.M4A', 'Audio song', 'Mp4 artist', 'Mp4 album', 4)
        found = self.scan()
        self.assertEqual(set(found), {'Video song', 'Audio song'})
        self.assertEqual((found['Video song']['artist'], found['Video song']['album'], found['Video song']['track']),
                         ('Mp4 artist', 'Mp4 album', '3'))

    def test_damaged_files_fall_back_to_the_filename(self):
        (self.root / 'broken.flac').write_bytes(b'fLaC\x84\xff\xff\xff\x01')
        (self.root / 'short.m4a').write_bytes(struct.pack('>I', 4) + b'moov')
        (self.root / 'huge.mp4').write_bytes(struct.pack('>I', 0xFFFFFFF0) + b'moov' + bytes(8))
        found = self.scan()
        self.assertEqual(set(found), {'broken', 'short', 'huge'})
        self.assertEqual(found['broken']['album'], 'Unknown album')

    def test_stream_sends_the_right_content_type(self):
        flac(self.root / 'a.flac', 'A')
        mp4(self.root / 'b.m4a', 'B')
        mp4(self.root / 'c.mp4', 'C')
        found = self.scan()
        server = StudioServer(('127.0.0.1', 0), Handler)
        server.state = self.state
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = f'http://127.0.0.1:{server.server_port}'
        cookie = urlopen(base + '/', timeout=4).headers['Set-Cookie'].split(';')[0]
        for title, expected in (('A', 'audio/flac'), ('B', 'audio/mp4'), ('C', 'video/mp4')):
            request = Request(f'{base}/api/music/stream/{found[title]["id"]}', headers={'Cookie': cookie})
            with urlopen(request, timeout=4) as response:
                self.assertEqual(response.headers['Content-Type'], expected)


class AlbumTests(Base):
    def setUp(self):
        super().setUp()
        flac(self.root / '1.flac', 'One', 'Alice', 'Greatest Hits', '1')
        flac(self.root / '2.flac', 'Two', 'Bob', 'greatest hits', '2')
        flac(self.root / '3.flac', 'Three', 'Alice', 'Solo', '1')
        self.lib.scan()

    def test_albums_with_the_same_name_are_one_album(self):
        albums = self.lib.query({'mode': 'albums'})
        self.assertEqual(albums['total'], 2)
        merged, solo = albums['items']
        self.assertEqual((merged['album'].lower(), merged['artist'], merged['tracks']),
                         ('greatest hits', 'Various artists', 2))
        self.assertEqual((solo['album'], solo['artist']), ('Solo', 'Alice'))

    def test_opening_a_merged_album_lists_every_track_in_track_order(self):
        rows = self.lib.query({'mode': 'tracks', 'album': 'Greatest Hits'})['items']
        self.assertEqual([t['title'] for t in rows], ['One', 'Two'])

    def test_voice_plays_the_whole_merged_album(self):
        entities = voice_commands.music(self.state)
        whole = voice_commands.match('play album greatest hits', {}, entities)['arg']
        self.assertEqual(whole['artist'], '')
        one = voice_commands.match('play album greatest hits by Bob', {}, entities)['arg']
        self.assertEqual(one['artist'], 'Bob')

    def test_a_whole_album_joins_a_playlist_once_and_in_order(self):
        playlist = self.lib.change({'op': 'create_playlist', 'name': 'Mix'})['id']
        second = next(t for t in self.lib.query({})['items'] if t['title'] == 'Two')
        self.lib.change({'op': 'playlist_add', 'playlist': playlist, 'id': second['id']})
        add = {'op': 'playlist_add_album', 'playlist': playlist, 'album': 'GREATEST HITS'}
        self.assertEqual(self.lib.change(add), {'added': 1})
        self.assertEqual(self.lib.change(add), {'added': 0})
        rows = self.lib.query({'mode': 'playlist', 'id': playlist})['items']
        self.assertEqual([t['title'] for t in rows], ['Two', 'One'])

    def test_adding_an_unknown_album_says_so(self):
        playlist = self.lib.change({'op': 'create_playlist', 'name': 'Mix'})['id']
        with self.assertRaises(music.MusicError) as caught:
            self.lib.change({'op': 'playlist_add_album', 'playlist': playlist, 'album': 'Nothing'})
        self.assertEqual(caught.exception.status, 404)


class FolderDialogTests(Base):
    def test_returns_the_chosen_folder(self):
        done = subprocess.CompletedProcess([], 0, stdout='/mnt/My music\n')
        with patch('backend.music.subprocess.run', return_value=done) as run:
            self.assertEqual(self.lib.change({'op': 'pick_folder'}), {'path': '/mnt/My music'})
        self.assertEqual(run.call_args.args[0][:2], ['kdialog', '--getexistingdirectory'])

    def test_cancel_returns_an_empty_path(self):
        with patch('backend.music.subprocess.run', return_value=subprocess.CompletedProcess([], 1, stdout='')):
            self.assertEqual(self.lib.change({'op': 'pick_folder'}), {'path': ''})

    def test_missing_dialog_says_to_type_the_path(self):
        with patch('backend.music.subprocess.run', side_effect=FileNotFoundError):
            with self.assertRaises(music.MusicError) as caught:
                self.lib.change({'op': 'pick_folder'})
        self.assertEqual(caught.exception.status, 503)
        self.assertIn('Type the path', str(caught.exception))


if __name__ == '__main__':
    unittest.main()

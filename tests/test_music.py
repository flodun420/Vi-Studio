import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from backend.app import StudioState
from backend import music


def synchsafe(n):
    return bytes((n>>21&127,n>>14&127,n>>7&127,n&127))


def fixture(path, title='Test track', version=3):
    body=b''
    for key,text in [('TIT2',title),('TPE1','Artist A'),('TALB','Album A'),('TRCK','2')]:
        raw=b'\x03'+text.encode()
        length=synchsafe(len(raw)) if version==4 else len(raw).to_bytes(4,'big')
        body+=key.encode()+length+b'\0\0'+raw
    path.write_bytes(b'ID3'+bytes((version,0,0))+synchsafe(len(body))+body+b'\xff\xfb'+b'\0'*512)


class MusicTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        home=Path(self.temp.name)
        self.root=home/'R2D2'/'Music';self.root.mkdir(parents=True)
        self.state=StudioState(home/'db')
        self.lib=self.state.music
        self.lib.change({'op':'add_root','path':str(self.root)})
        self.path=self.root/'one.mp3';fixture(self.path,'Café <test>')

    def test_incremental_and_playlists(self):
        first=self.lib.scan()['results'][0];self.assertEqual(first['added'],1)
        item=self.lib.query({})['items'][0];ident=item['id']
        self.assertEqual(item['title'],'Café <test>')
        self.assertEqual(item['artist'],'Artist A')
        self.assertEqual(self.lib.query({'mode':'artists'})['items'][0]['tracks'],1)
        self.assertEqual(self.lib.query({'mode':'albums'})['items'][0]['album'],'Album A')
        self.assertEqual(self.lib.query({'q':'Café'})['total'],1)
        with patch('backend.music.tags',side_effect=AssertionError('unchanged tags read')):
            self.assertEqual(self.lib.scan()['results'][0]['unchanged'],1)
        self.lib.change({'op':'favorite','id':ident,'value':True})
        playlist=self.lib.change({'op':'create_playlist','name':'Road trip'})['id']
        self.lib.change({'op':'playlist_add','playlist':playlist,'id':ident})
        fixture(self.path,'Updated track and title',4)
        self.assertEqual(self.lib.scan()['results'][0]['updated'],1)
        self.assertEqual(self.lib.query({'mode':'favorites'})['items'][0]['id'],ident)
        self.assertEqual(self.lib.query({'mode':'playlist','id':playlist})['items'][0]['title'],'Updated track and title')
        self.state=StudioState(self.state.data_dir)
        self.assertEqual(self.state.music.meta()['playlists'][0]['name'],'Road trip')
        self.path.unlink()
        self.assertEqual(self.state.music.scan()['results'][0]['missing'],1)
        self.assertEqual(self.state.music.query({'mode':'favorites'})['items'][0]['available'],0)
        fixture(self.path,'Back')
        self.state.music.scan()
        self.assertEqual(self.state.music.query({'mode':'favorites'})['items'][0]['available'],1)

    def test_search_ignores_capitals_with_accents_and_keeps_signs(self):
        fixture(self.path,'Été à 100% \\o_o/')
        fixture(self.root/'two.mp3','Ete a 100 oxo')
        self.lib.scan()
        for q in ('été','ÉTÉ','E\u0301te\u0301','100%','\\o','o_o'):
            with self.subTest(q):
                self.assertEqual([t['title'] for t in self.lib.query({'q':q})['items']],['Été à 100% \\o_o/'])
        self.assertEqual(self.lib.query({'q':'artist a'})['total'],2)

    def test_offline_and_symlinks(self):
        outside=self.root.parent/'outside.mp3';fixture(outside,'Secret')
        (self.root/'link.mp3').symlink_to(outside)
        (self.root/'linkdir').symlink_to(self.root.parent,target_is_directory=True)
        self.lib.scan()
        self.assertEqual(self.lib.query({})['total'],1)
        ident=self.lib.query({})['items'][0]['id']
        self.path.rename(self.root/'backup.txt')
        self.path.symlink_to(outside)
        with self.assertRaises(music.MusicError):
            with self.lib.stream(ident):pass
        self.path.unlink()
        (self.root/'backup.txt').rename(self.path)
        self.lib.change({'op':'favorite','id':ident,'value':True})
        self.root.rename(self.root.with_name('offline'))
        self.assertGreater(self.lib.scan()['results'][0]['errors'],0)
        self.assertFalse(self.lib.meta()['roots'][0]['online'])
        self.assertEqual(self.lib.query({'mode':'favorites'})['total'],1)
        with self.assertRaises(music.MusicError):
            with self.lib.stream(ident):pass

    def test_ranges_and_untrusted_inputs(self):
        self.lib.scan();ident=self.lib.query({})['items'][0]['id']
        with self.lib.stream(ident) as (f,st,_):
            self.assertEqual(f.read(3),b'ID3')
            self.assertEqual(music.byte_range('bytes=2-5',st.st_size),(2,5,True))
            self.assertEqual(music.byte_range('bytes=-4',st.st_size),(st.st_size-4,st.st_size-1,True))
        for value in ['bytes=9-1','bytes=999-','bytes=0-1,3-4','bytes=-0']:
            with self.assertRaises(music.MusicError):music.byte_range(value,10)
        for payload in [{'op':'add_root','path':'relative'},{'op':'add_root','path':'/'},{'op':'add_root','path':str(self.root)},{'op':'favorite','id':'../../etc/passwd','value':True}]:
            with self.assertRaises(music.MusicError):self.lib.change(payload)

    def test_id3v1_and_oversize_fallback(self):
        p=self.root/'plain.mp3'
        p.write_bytes(b'foobar'+b'TAG'+b'Title'.ljust(30,b'\0')+b'Artist'.ljust(30,b'\0')+b'Album'.ljust(30,b'\0')+b'\0'*35)
        with p.open('rb') as f:self.assertEqual(music.tags(f,p.name)['title'],'Title')
        p.write_bytes(b'ID3\x03\0\0'+synchsafe(music.MAX_TAG+1))
        with p.open('rb') as f:self.assertEqual(music.tags(f,p.name)['title'],'plain')

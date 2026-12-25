import base64
import io
import tempfile
import unittest
import zipfile

from backend import app


class ManuscriptExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.state = app.StudioState(self.temp.name, None)

    def tearDown(self):
        self.temp.cleanup()

    def export(self, form, paragraphs):
        result = app.writer_call(self.state, dict(op="exportDocument", format=form, title="Book",
                                                 font="Liberation Serif", points=12, paragraphs=paragraphs))
        return zipfile.ZipFile(io.BytesIO(base64.b64decode(result["data"])))

    def chapters(self):
        return [dict(text="Chapter 1", kind="heading", align="center", **{"break": True}),
                dict(text="It rained.", kind="text", align="left")]

    def test_docx_heading_starts_a_new_page(self):
        xml = self.export("docx", self.chapters()).read("word/document.xml").decode()
        self.assertEqual(xml.count("<w:pageBreakBefore/>"), 1)
        self.assertIn("Chapter 1", xml)

    def test_odt_heading_starts_a_new_page(self):
        xml = self.export("odt", self.chapters()).read("content.xml").decode()
        self.assertIn('fo:break-before="page"', xml)
        self.assertIn('text:style-name="headingcenterbreak"', xml)

    def styled(self):
        return [dict(text="She waited long.", kind="text", align="left",
                     runs=[["She ", 0], ["waited", 2], [" ", 0], ["long", 1], [".", 0]])]

    def test_docx_keeps_bold_and_italic(self):
        xml = self.export("docx", self.styled()).read("word/document.xml").decode()
        self.assertRegex(xml, r"<w:i/>(?:(?!</w:r>).)*>waited<")
        self.assertRegex(xml, r"<w:b/>(?:(?!</w:r>).)*>long<")
        self.assertNotRegex(xml, r"<w:[bi]/>(?:(?!</w:r>).)*>She <")

    def test_odt_keeps_bold_and_italic(self):
        xml = self.export("odt", self.styled()).read("content.xml").decode()
        self.assertIn('<text:span text:style-name="S2">waited</text:span>', xml)
        self.assertIn('<text:span text:style-name="S1">long</text:span>', xml)
        self.assertIn('style:name="S2" style:family="text"', xml)

    def test_runs_must_say_the_same_as_the_paragraph(self):
        for runs in ([["Other", 0]], [["She waited long.", 9]], "no"):
            with self.assertRaises(app.AppError):
                self.export("docx", [dict(self.styled()[0], runs=runs)])

    def test_heading_without_break_stays_on_the_page(self):
        xml = self.export("docx", [dict(text="Act 1", kind="heading", align="center")]).read("word/document.xml").decode()
        self.assertNotIn("pageBreakBefore", xml)

    def test_a_long_novel_is_accepted(self):
        paragraphs = [dict(text="word " * 2000, kind="text", align="left") for _ in range(90)]
        self.assertIn("word/document.xml", self.export("docx", paragraphs).namelist())

    def test_an_endless_document_is_refused(self):
        paragraphs = [dict(text="x" * 100_000, kind="text", align="left") for _ in range(31)]
        with self.assertRaises(app.AppError):
            self.export("docx", paragraphs)


if __name__ == "__main__":
    unittest.main()

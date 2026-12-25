import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from sections import sections,windows

class SectionTest(unittest.TestCase):
    def test_cross_page_warning(self):
        pages=[(4,'text',['EQUIPMENT SAFETY','Do not—','• touch the wires']),
               (5,'text',['5','• remove the cover','Routine maintenance:','Check the seals.'])]
        safety,maintenance=sections(pages)
        start,end,kind,body=next(windows(safety[1]))
        self.assertEqual((4,5),(start,end))
        self.assertIn('Do not— • touch the wires • remove the cover',body)
        self.assertNotIn('maintenance',body)
        self.assertEqual(maintenance[0],'Routine maintenance:')
    def test_printed_breaks_do_not_change_windows(self):
        text=['one two three four five six seven eight nine ten']*100
        def bodies(pages):
            units=list(sections(pages))
            self.assertEqual(len(units),1)
            return [s for a,b,k,s in windows(units[0][1])]
        # Vary the running text so it is not recognized as page furniture.
        text=[line+' '+str(i) for i,line in enumerate(text)]
        self.assertEqual(bodies([(1,'text',text)]),bodies([(1,'text',text[:40]),(2,'OCR',text[40:])]))
    def test_continuation(self):
        pages=[(1,'text',['WATER SUPPLY','Keep drinking wa-']),(2,'text',['Water supply (continued)','ter sealed.'])]
        unit,=sections(pages)
        self.assertIn('water sealed.',next(windows(unit[1]))[-1])
if __name__=='__main__':unittest.main()

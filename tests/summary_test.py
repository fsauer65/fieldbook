import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from summarize import summarize,encoder

examples=[
 ('We hope you are enjoying the new year. Your lease ends March 15 and must be renewed by February 1. Contact our office for more information. The monthly rent will increase to $950. Thank you for your business.', ['February 1','$950']),
 ('The neighborhood association met Tuesday to discuss maintenance. The board voted to replace the pump by June 4. Residents must store water before the outage from 8 AM to noon. The treasurer also reviewed last year’s routine expenses. The meeting was well attended. Thank you for supporting the neighborhood association.', ['June 4','noon']),
 ('Trail crews inspected the bridge after heavy rains. The bridge is closed until repairs are completed. Hikers should take the signed detour via Pine Trail. This area has historically received heavy summer rains. The next inspection is scheduled for August 12.', ['closed','Pine Trail']),
 ('This is a reminder from the county records department. The deed transfer is effective October 1. The original deed must remain in the family trust folder. A printed copy was mailed to the home address. We appreciate your patience during processing.', ['October 1','trust folder']),
 ('The service inspection took place at our workshop. The technician found a cracked hose on the water pump. Replace the hose before starting the motor. The warranty expires on July 30. Our workshop is open every weekday.', ['hose','July 30'])
]
class Summary(unittest.TestCase):
 def test_excerpts(self):
  enc=encoder(1)
  for text,expected in examples:
   with self.subTest(expected=expected):
    out=summarize(text,enc)['quotes']
    self.assertTrue(all(s in text for s in out))
    for key in expected:self.assertIn(key,' '.join(out))
 def test_long_inventory(self):
  rows=[f'Inventory entry {i} includes the records for collection number {i} and the accompanying map series for the region. Additional notes for catalog entry {i} include location, provenance and index records for the same collection.' for i in range(610)]
  text='\n'.join(rows)
  out=summarize(text,encoder(1))
  self.assertGreater(len(text),120000)
  self.assertGreater(out['parts'],1)
  self.assertTrue(1<len(out['quotes'])<=8)
  self.assertTrue(all(s in text for s in out['quotes']))
  self.assertLess(text.index(out['quotes'][0]),len(text)//3)
  self.assertGreater(text.index(out['quotes'][-1]),2*len(text)//3)
 def test_limits(self):
  for text in ['', 'word '*30000]:
   self.assertIn('error',summarize(text,None))
if __name__=='__main__':unittest.main()

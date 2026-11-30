import type { Facility } from '../shared/types';

const seed: Array<[string, string, string, string, string]> = [
  ['sup-001','Porto Main Factory','Portugal','Porto','Rua de Santa Catarina 120'], ['sup-001','Braga Knitting Mill','Portugal','Braga','Avenida Central 44'],
  ['sup-001','Lisbon Finishing House','Portugal','Lisbon','Rua Augusta 18'], ['sup-001','Aveiro Textile Works','Portugal','Aveiro','Rua do Carmo 7'],
  ['sup-002','Lodz Garment Plant','Poland','Lodz','Piotrkowska 55'], ['sup-002','Krakow Cutting Center','Poland','Krakow','Florianska 21'],
  ['sup-002','Gdansk Sewing Works','Poland','Gdansk','Dluga 31'], ['sup-002','Poznan Fabric Unit','Poland','Poznan','Polwiejska 12'],
  ['sup-003','Shanghai Apparel Campus','China','Shanghai','Pudong Road 88'], ['sup-003','Suzhou Textile Mill','China','Jiangsu','Suzhou Industrial Park'],
  ['sup-003','Hangzhou Garment Works','China','Zhejiang','Qingchun Road 16'], ['sup-003','Ningbo Finishing Plant','China','Zhejiang','Yongjiang Road 30'],
  ['sup-004','Tiruppur Stitching Unit','India','Tamil Nadu','Avinashi Road 102'], ['sup-004','Bengaluru Textile House','India','Karnataka','MG Road 58'],
  ['sup-004','Delhi Apparel Center','India','Delhi','Okhla Phase II'], ['sup-004','Jaipur Craft Works','India','Rajasthan','MI Road 9'],
  ['sup-005','Ho Chi Minh Sewing Plant','Vietnam','Ho Chi Minh City','Binh Tan District'], ['sup-005','Da Nang Garment Works','Vietnam','Da Nang','Hai Chau District'],
  ['sup-005','Hanoi Textile Center','Vietnam','Hanoi','Cau Giay District'], ['sup-005','Can Tho Stitching Unit','Vietnam','Can Tho','Ninh Kieu District'],
  ['sup-006','Cape Town Apparel Works','South Africa','Western Cape','Voortrekker Road 40'], ['sup-006','Durban Textile Plant','South Africa','KwaZulu-Natal','Umgeni Road 15'],
  ['sup-006','Johannesburg Garment Unit','South Africa','Gauteng','Commissioner Street 22'], ['sup-006','Gqeberha Sewing Center','South Africa','Eastern Cape','Main Road 6'],
];
export const facilities: Facility[] = seed.map(([supplierId, name, country, region, address], index) => ({ id: `fac-${String(index + 1).padStart(3, '0')}`, supplierId, name, country, region, address, status: 'active' }));

// Word lists and reference tables.

export const WORDS = ('THE OF AND TO IN IS YOU THAT IT HE WAS FOR ON ARE AS WITH HIS THEY AT BE THIS HAVE FROM OR ONE HAD BY ' +
  'BUT NOT WHAT ALL WERE WE WHEN YOUR CAN SAID THERE USE AN EACH WHICH SHE DO HOW THEIR IF WILL UP OTHER ABOUT OUT MANY ' +
  'THEN THEM THESE SO SOME HER WOULD MAKE LIKE HIM INTO TIME HAS LOOK TWO MORE WRITE GO SEE NUMBER NO WAY COULD PEOPLE MY ' +
  'THAN FIRST WATER BEEN CALL WHO NOW FIND LONG DOWN DAY DID GET COME MADE MAY PART OVER NEW SOUND TAKE ONLY LITTLE WORK ' +
  'KNOW PLACE YEAR LIVE ME BACK GIVE MOST VERY AFTER THING OUR JUST NAME GOOD MAN THINK SAY GREAT WHERE HELP MUCH BEFORE ' +
  'LINE RIGHT TOO MEAN OLD ANY SAME TELL RADIO ANTENNA POWER SIGNAL STATION BAND KEY CODE COPY RAIN SUN WIND COLD WARM ' +
  'HERE WEATHER NOISE CLEAR STRONG WEAK NEAR EAST WEST NORTH SOUTH NIGHT MORNING TREE WIRE MAST PORTABLE SUMMIT PARK').split(' ');

export const ABBR = {
  CQ: 'calling any station', DE: 'from', K: 'over', R: 'received', BK: 'break', TU: 'thank you', TNX: 'thanks',
  FB: 'fine business, good', OM: 'old man, friend', YL: 'young lady', XYL: 'wife', UR: 'your, you are',
  RST: 'readability, strength, tone', ES: 'and', HR: 'here', HW: 'how do you copy', FER: 'for', AGN: 'again',
  PSE: 'please', RIG: 'radio', ANT: 'antenna', PWR: 'power', WX: 'weather', TEMP: 'temperature', GM: 'good morning',
  GA: 'good afternoon', GE: 'good evening', GN: 'good night', GL: 'good luck', GD: 'good', DX: 'distant station',
  CUL: 'see you later', CUAGN: 'see you again', BTU: 'back to you', CFM: 'confirm', NR: 'number', SIG: 'signal',
  VY: 'very', SRI: 'sorry', NW: 'now', ABT: 'about', HPE: 'hope', CPY: 'copy', MNI: 'many', WKD: 'worked',
  CONDX: 'conditions', TEST: 'contest', '5NN': '599 with cut numbers', 73: 'best regards', 88: 'love and kisses'
};

export const QCODES = {
  QRG: 'exact frequency', QRL: 'frequency in use', QRM: 'interference from stations', QRN: 'static noise',
  QRO: 'raise power, high power', QRP: 'lower power, low power', QRQ: 'send faster', QRS: 'send slower',
  QRT: 'stop sending, closing down', QRV: 'ready', QRX: 'stand by', QRZ: 'who is calling me', QSB: 'fading',
  QSL: 'receipt confirmed', QSO: 'contact', QSY: 'change frequency', QTH: 'location'
};

export const PROS = {
  AR: 'end of message', SK: 'end of contact', BT: 'separator, sent as =', KN: 'over to the named station only',
  AS: 'wait', BK: 'break in', HH: 'error, eight dits', SOS: 'distress'
};

export const PFX = ('K W N AA AB KA KB KC WA WB VE VA EA EA DL DJ DK G M GM F I IK ON PA OH SM LA OZ OK OM SP HA YO LZ UA RA ' +
  'UR JA JH VK ZL ZS PY LU CE CX XE CO HK YV TI CT EI OE HB S5 9A SV TA 4X A6 VU HL BY YB DU 9V 5B CN 3B FR ZD V5 TF OX').split(' ');

export const NAMES = ('TOM BOB JIM BILL MIKE DAVE JOHN PAUL MARK STEVE PETE ANA MARIA JOSE LUIS JUAN PEDRO HANS KLAUS JEAN ' +
  'MARC ANDY IAN KEN RON ED AL SAM MAX LEO NICK ALEX YURI IVAN TARO KENJI RAJ SVEN LARS').split(' ');

export const QTHS = ['MADRID', 'BILBAO', 'LISBON', 'PARIS', 'LYON', 'BERLIN', 'MUNICH', 'LONDON', 'LEEDS', 'ROME', 'MILAN',
  'VIENNA', 'PRAGUE', 'WARSAW', 'OSLO', 'HELSINKI', 'ATHENS', 'BOSTON', 'DENVER', 'AUSTIN', 'SEATTLE', 'TORONTO', 'TOKYO',
  'OSAKA', 'SYDNEY', 'PERTH', 'CAPE TOWN', 'NAIROBI', 'LIMA', 'QUITO', 'BOGOTA'];

export const RIGS = 'IC7300 IC705 FT891 FT817 FT818 KX2 KX3 K3 TS590 QCX QMX G90 FT710 IC7610 TRUSDX'.split(' ');
export const ANTS = ['DIPOLE', 'EFHW', 'VERTICAL', 'YAGI', 'LOOP', 'GP', 'INV V', 'LW', 'DELTA LOOP', 'HEX BEAM'];
export const WXS = 'SUNNY CLOUDY RAIN WINDY FOG SNOW FINE HOT COLD CLEAR'.split(' ');

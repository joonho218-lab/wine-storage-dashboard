import React, { useState, useMemo, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from './supabase';
import {
  Wine, Search, Upload, Download,
  ExternalLink, Plus,
  Grid3X3, History, RotateCcw, X, Camera, RefreshCw, DatabaseBackup,
  PlusCircle, Trash2,
  Edit3, MapPin, AlertCircle, AlertTriangle, FileSpreadsheet, ClipboardCheck, QrCode, Package
} from 'lucide-react';
import RackMap from './components/RackMap';
import Cellar7Map from './components/Cellar7Map';
import SamdoMap from './components/SamdoMap';
import PhotoBulkAttach from './components/PhotoBulkAttach';
import RecordPanel from './components/RecordPanel';
import FilterBar from './components/FilterBar';
import { GroupCards, GroupTable } from './components/WineList';
import SyncReview from './components/SyncReview';
import CheckPanel from './components/CheckPanel';
import BulkAdd from './components/BulkAdd';
import TemplateImport from './components/TemplateImport';
import FitText from './components/FitText';
import BackupPanel from './components/BackupPanel';
import EnglishBulkEdit from './components/EnglishBulkEdit';
import { scanWinePhotos, matchExisting, MAX_SCAN_PHOTOS } from './lib/labelScan';
import { findIssues } from './lib/checks';
import { prepareQuery, matchesQuery, searchKey, boxTokens, boxQuery } from './lib/search';
import { boxesOf, boxesWithQty, hasBoxes, legacyBoxes, addToSpot, boxLabel, stripPlaceFromNote, normBox } from './lib/boxes';
import BoxMigrate from './components/BoxMigrate';
import StockTake from './components/StockTake';
import BoxLabels from './components/BoxLabels';
import { groupByRow, expectedNow } from './lib/stocktake';
import { downloadStyledExcel } from './lib/exportExcel';
import { MoreIcon, InOutIcon, ListIcon } from './components/icons';
import {
  WALL_RACKS, CENTER_RACKS, rackMatches, rackLabel, vintageNumber,
  buildGroups, sortGroups, groupKeyOf,
  FLOORS, FLOOR_IDS, FLOOR4_RACK, FLOOR5_RACK, FLOOR7_RACK, FLOOR7_MEETING_RACK, SAMDO_RACK, SAMDO_OUT_RACK, floorOf, floorLabel, floorRack, sameSite,
} from './lib/wine';

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

const COMMON_RACKS = [
  ...Array.from({ length: 27 }, (_, i) => `${i + 1}번랙`),
  '중앙랙(1번줄)', '중앙랙(2번줄)', '중앙랙(3번줄)', '중앙랙(4번줄)', '중앙랙(5번줄)', '중앙랙(6번줄)',
  '1번랙(천장)', '4,7번랙(천장)', '샴페인박스(1)', '샴페인박스(2)', '나라셀러박스', '삼도빌딩박스', FLOOR4_RACK, FLOOR5_RACK, FLOOR7_RACK, FLOOR7_MEETING_RACK, SAMDO_RACK, '직접입력'
];
// 4층 탭에서는 4층 셀러를 맨 앞에 보여줘요
// 2층 밖 장소 탭에서는 그 장소 위치를 맨 앞에 보여줘요
// 삼도빌딩은 구역(USA1·USA2·중앙셀러·ITALY·FRANCE·SPAIN·CHAMPAGNE)도 고를 수 있게
const SAMDO_RACKS = [SAMDO_RACK, ...['USA1', 'USA2', '중앙셀러', 'ITALY', 'FRANCE·SPAIN', 'CHAMPAGNE'].map(s => `${SAMDO_RACK} ${s}`)];
const racksFor = (floor) => floor === '2F' ? COMMON_RACKS
  : floor === 'SD' ? [...SAMDO_RACKS, SAMDO_OUT_RACK, ...COMMON_RACKS.filter(r => !SAMDO_RACKS.includes(r))]
  : floor === 'SDX' ? [SAMDO_OUT_RACK, ...SAMDO_RACKS, ...COMMON_RACKS.filter(r => !SAMDO_RACKS.includes(r))]
  : floor === '7F' ? [FLOOR7_RACK, FLOOR7_MEETING_RACK, ...COMMON_RACKS.filter(r => r !== FLOOR7_RACK && r !== FLOOR7_MEETING_RACK)]
  : [floorRack(floor), ...COMMON_RACKS.filter(r => r !== floorRack(floor))];

const MASTER_WINE_DICTIONARY = {
  '필립 파칼레 샹볼 뮈지니 1등급 "레 상티에"': 'Philippe Pacalet Chambolle-Musigny 1er Cru Les Sentiers',
  '샤또 레 까름 오 브리옹': 'Château Les Carmes Haut-Brion',
  '(OT) 앙리 부아요 슈발리에 몽라세 그랑 크뤼 블랑': 'Domaine Henri Boillot Chevalier-Montrachet Grand Cru Blanc',
  '(OT) 앙리 부아요 슈발리에 몽라셰 그랑 크뤼 블랑': 'Domaine Henri Boillot Chevalier-Montrachet Grand Cru Blanc',
  '마세토 (토스카나)': 'Tenuta dell\'Ornellaia Masseto',
  '(OT) 도멘 꼬쉬 뒤리 퓔리니 몽라세 레 앙세니에르': "Domaine Coche-Dury Puligny-Montrachet 'Les Enseignères'",
  '(OT) 도멘 꼬쉬 뒤리 퓔리니 몽라셰 레 앙세니에르': "Domaine Coche-Dury Puligny-Montrachet 'Les Enseignères'",
  '그르기치 힐스 욘트빌 올드 바인 까베르네 소비뇽': 'Grgich Hills Estate Yountville Old Vine Cabernet Sauvignon',
  '로버트 몬다비,까베르네 소비뇽 리저브': 'Robert Mondavi Winery Cabernet Sauvignon Reserve',
  '로버트 몬다비 까베르네 소비뇽': 'Robert Mondavi Winery Cabernet Sauvignon',
  '로버트 몬다비 리저브': 'Robert Mondavi Winery Cabernet Sauvignon Reserve',
  '로버트 몬다비,까베르네 소비뇽 리저브(50주년 에디션)': 'Robert Mondavi Cabernet Sauvignon Reserve 50th Anniversary',
  '로버트 몬다비,까베르네 소비뇽 버티칼 세트': 'Robert Mondavi Cabernet Sauvignon Reserve Vertical Collection',
  '더 마스코트': 'The Mascot (Harlan Family)',
  '씨네퀴넌': 'Sine Qua Non',
  '씨네퀴넌 750ml': 'Sine Qua Non',
  '제이드 팰리스 골프클럽': 'Jade Palace Golf Club Private Reserve',
  '피터 마이클, 레 파보': 'Peter Michael Winery Les Pavots',
  'Grgich Hills Yountville Old Vine C/S': 'Grgich Hills Estate Yountville Old Vine Cabernet Sauvignon',
  '오퍼스원': 'Opus One',
  '오퍼스 원': 'Opus One',
  '도미누스': 'Dominus Estate (Christian Moueix)',
  '문차이 코 레오니스': 'Moontsai Cor Leonis Cabernet Sauvignon',
  '오소메': "O'Shaughnessy Estate Winery Cabernet Sauvignon",
  '케이머스': 'Caymus Vineyards Cabernet Sauvignon',
  '케이머스 S.셀렉션': 'Caymus Vineyards Special Selection Cabernet Sauvignon',
  '케이머스 S.셀렉션 (매그넘)': 'Caymus Vineyards Special Selection Cabernet Sauvignon 1.5L',
  '더저지': 'Kongsgaard The Judge Chardonnay',
  '꽁스가르드 샤도네이': 'Kongsgaard Chardonnay Napa Valley',
  'My hands': 'Two Hands My Hands Shiraz',
  '볼드멀버리': 'Bald Mountain Cabernet Sauvignon',
  '할란에스테이트': 'Harlan Estate',
  '조셉 펠프스 빈야드': 'Joseph Phelps Vineyards Insignia / Cabernet Sauvignon',
  '나파벨리 까베르네 쇼비뇽 리져브': 'Napa Valley Cabernet Sauvignon Reserve',
  '아나코타 몬타나 까베르네 쇼비뇽': 'Anakota Helena Montana Vineyard Cabernet Sauvignon',
  '하이츠 마르따스 빈야드 카버네 소비뇽': "Heitz Cellar Martha's Vineyard Cabernet Sauvignon",
  '레비아탄(매그넘)': 'Leviathan Red Blend 1.5L',
  '스크리밍 이글': 'Screaming Eagle Cabernet Sauvignon',
  '스크리밍 이글 소비뇽 블랑': 'Screaming Eagle Sauvignon Blanc',
  '캡샌디 엔드레 750ml': 'Kapcsándy Family Winery Estate Cuvée Endre',
  '토브렉, 런릭': 'Torbreck RunRig Shiraz',
  '토브렉, 레어드 1500ml': 'Torbreck The Laird 1.5L',
  '우드커터스 쉬라즈': "Torbreck Woodcutter's Shiraz",
  '힐 오브 그레이스 쉬라즈': 'Henschke Hill of Grace Shiraz',
  '펠릭스 카예호, 셀렉시온 데 비녜도스 데 라 파밀리아': 'Bodegas Félix Callejo Selección de Viñedos de la Familia',
  '발부에나': 'Vega Sicilia Valbuena 5°',
  '우니코': 'Vega Sicilia Único',
  '토마스 에스테반': 'Tomás Esteban Ribera del Duero',
  '삔띠아': 'Pintia (Vega Sicilia) Toro',
  '가야, 다르마지': 'Gaja Darmagi Cabernet Sauvignon',
  '사시까이아': 'Tenuta San Guido Sassicaia',
  '사시까이아 6L': 'Tenuta San Guido Sassicaia Imperial 6L',
  '주세페 퀸타렐리, 아마로네 델라 발폴리첼라 클라시코': 'Giuseppe Quintarelli Amarone della Valpolicella Classico',
  '루체 브루넬로 디 몬탈치노 1500ml': 'Tenuta Luce Brunello di Montalcino 1.5L',
  '루체 브루넬로 디 몬탈치노 3000ml': 'Tenuta Luce Brunello di Montalcino 3.0L',
  '루체': 'Tenuta Luce Luce Toscana',
  'Luce 1800ml': 'Tenuta Luce Luce Toscana 1.8L',
  '프레스코발디,카스텔지오콘도 리제르바 1500ml': 'Frescobaldi CastelGiocondo Brunello di Montalcino Riserva 1.5L',
  '프레스코발디,카스텔지오콘도 리제르바 3000ml': 'Frescobaldi CastelGiocondo Brunello di Montalcino Riserva 3.0L',
  'Masseto (T)': 'Tenuta dell\'Ornellaia Masseto',
  '마세토': 'Tenuta dell\'Ornellaia Masseto',
  '마세토 750ml': 'Tenuta dell\'Ornellaia Masseto',
  '마세토 21': 'Tenuta dell\'Ornellaia Masseto',
  '마세티노': 'Tenuta dell\'Ornellaia Massetino',
  '가야, 브루넬로 디 몬탈치노 수가릴레': 'Pieve Santa Restituta (Gaja) Brunello di Montalcino Sugarille',
  '가야, 스페르스': 'Gaja Sperss Langhe / Barolo',
  '가야 나무 박스': 'Gaja Wooden Box Collection',
  '고르고나 Gorgona': 'Frescobaldi Gorgona Bianco',
  '가야, 소리 산 로렌조': 'Gaja Sorì San Lorenzo',
  '가야, 소리 틸딘': 'Gaja Sorì Tildìn',
  '가야, 코스타 루씨': 'Gaja Costa Russi',
  '로카 디 프라시넬로, 바포네로': 'Rocca di Frassinello Baffonero',
  '솔라이아': 'Antinori Solaia',
  'Biserno': 'Tenuta di Biserno Biserno',
  'Nittardrd': 'Fattoria Nittardi Casanuova di Nittardi',
  '몬테 안티코': 'Monte Antico Rosso Toscana',
  '팔라찌 테누타 디 트리노로 로쏘 토스카나': 'Tenuta di Trinoro Palazzi Rosso Toscana',
  'Brunello Di Montalcino (매그넘)': 'Brunello di Montalcino Riserva 1.5L',
  '가이아 앤 레이 750ml': 'Gaja Gaia & Rey Chardonnay',
  '지아코모 콘테르노 몬포르티노 14 1500ml': 'Giacomo Conterno Barolo Riserva Monfortino 1.5L',
  '이 소디 산 니콜로750ml': 'Castellare di Castellina I Sodi di San Niccolò',
  'VINO BIANCO': 'Vino Bianco d\'Italia',
  'VINO ROSSO': 'Vino Rosso d\'Italia',
  '비네도 차드윅': 'Viñedo Chadwick Cabernet Sauvignon',
  'Almaviva 알마비바': 'Viña Almaviva',
  '세냐': 'Seña (Chadwick & Mondavi)',
  '테일러스 빈티지 포트': "Taylor Fladgate Vintage Port",
  '도멘 퐁소, 끌로 드 라 로슈 그랑 크뤼 뀌베 비에이유 비뉴': 'Domaine Ponsot Clos de la Roche Grand Cru Cuvée Vieilles Vignes',
  '샤또 무똥 로칠드': 'Château Mouton Rothschild',
  '알베르 비쇼, 샹볼 뮈지니': 'Albert Bichot Chambolle-Musigny',
  '조셉 페블레, 샹볼 뮈지니': 'Domaine Faiveley Chambolle-Musigny',
  '페리에 주에 1500ml': 'Perrier-Jouët Belle Epoque Brut Champagne 1.5L',
  '페리에 주에 벨에포크 750ml': 'Perrier-Jouët Belle Epoque Brut Champagne',
  '페블레, 꼬르똥 샤를마뉴 그랑 크뤼': 'Domaine Faiveley Corton-Charlemagne Grand Cru',
  '페블레, 샹베르땡 끌로 드 베즈 우브레 로딘 그랑크뤼': 'Domaine Faiveley Chambertin-Clos de Bèze Ouvrage Rodin Grand Cru',
  '페블레, 샹베르땡 끌로 드 베즈 그랑 크뤼': 'Domaine Faiveley Chambertin-Clos de Bèze Grand Cru',
  '페블레,바타르 몽라쉐 그랑 크뤼': 'Domaine Faiveley Bâtard-Montrachet Grand Cru',
  '페블레,비엥브뉘 바타르 몽라쉐 그랑 크뤼': 'Domaine Faiveley Bienvenues-Bâtard-Montrachet Grand Cru',
  '페블레, 꼬르똥 끌로 데 꼬르똥 그랑 크뤼': 'Domaine Faiveley Corton Clos des Cortons Faiveley Grand Cru',
  '페블레, 꼬르똥 끌로 데 꼬르똥 그랑 크뤼 1500ml': 'Domaine Faiveley Corton Clos des Cortons Grand Cru 1.5L',
  '페블레, 뮈즈니 그랑 크뤼': 'Domaine Faiveley Musigny Grand Cru',
  '페블레, 에세죠 그랑 크뤼': 'Domaine Faiveley Échezeaux Grand Cru',
  '(OT)Domaine Coche-Dury Puligny Montrachet Les Enseigneres': "Domaine Coche-Dury Puligny-Montrachet 'Les Enseignères'",
  '(OT)Henri Boillot Chevalier Montrachet Grand Cru Blanc': 'Domaine Henri Boillot Chevalier-Montrachet Grand Cru Blanc',
  'Ch. Les Carmes Haut Brion': 'Château Les Carmes Haut-Brion',
  'Phillip Pacalet Chambolle Musigny 1er Cru "Les Sentiers"': "Philippe Pacalet Chambolle-Musigny 1er Cru 'Les Sentiers'",
  '샤또 린치 바쥐': 'Château Lynch-Bages',
  '샤또 린쉬 바쥬': 'Château Lynch-Bages',
  '아르망드 브리냑 로제 750ml': 'Armand de Brignac Ace of Spades Brut Rosé Champagne',
  '크룩 KRUG 샴페인': 'Krug Grande Cuvée Brut Champagne',
  '헨리옷 HENRIOT 샴페인': 'Champagne Henriot Brut Millésimé',
  '꼬띠 로띠 라 뚜르크': 'E. Guigal Côte-Rôtie La Turque',
  '꼬띠 로띠 라 랑돈': 'E. Guigal Côte-Rôtie La Landonne',
  '꼬띠 로띠 라 물린': 'E. Guigal Côte-Rôtie La Mouline',
  '자쿠스 셀로스 750ml 샴페인': 'Jacques Selosse Initial Brut Champagne',
  '자쿠스 셀로스 샴페인': 'Jacques Selosse Brut Champagne',
  '자쿠스 셀로스 로제 브뤼 750ml': 'Jacques Selosse Brut Rosé Champagne',
  '파빌리온 루즈 샤또 마고': 'Pavillon Rouge du Château Margaux',
  '볼랭저, 007 그랑아네 009 1500ml': 'Champagne Bollinger 007 James Bond Collector 1.5L',
  '볼랭저, 피엔 18 AYC 1500ml': 'Champagne Bollinger PN AYC18 Brut 1.5L',
  '샤또 꼬스 데 뚜르넬': "Château Cos d'Estournel",
  '샤또 오-브리옹': 'Château Haut-Brion',
  '샤또 오-브리옹 블랑': 'Château Haut-Brion Blanc',
  '샤또 피지악': 'Château Figeac',
  '샤또 마고': 'Château Margaux',
  '샤또 슈발 블랑': 'Château Cheval Blanc',
  '샤또 오베이': 'Château Haut-Bailly',
  '샤또 뒤크르 보까이유': 'Château Ducru-Beaucaillou',
  '샤또 뽕떼 까네': 'Château Pontet-Canet',
  '샤또 팔머': 'Château Palmer',
  '샤또 레글리즈 끌리네': "Château L'Église-Clinet",
  '샤또 레오빌 라스 까스': 'Château Léoville-Las Cases',
  '돔페리뇽': 'Dom Pérignon Vintage Brut Champagne',
  '돔페리뇽 1500ml': 'Dom Pérignon Vintage Brut Champagne 1.5L',
  '돔페리뇽 750ml': 'Dom Pérignon Vintage Brut Champagne',
  '로랑페리에': 'Laurent-Perrier Brut Champagne',
  '볼랭저, 비에이 비뉴 프랑세스': 'Champagne Bollinger Vieilles Vignes Françaises',
  '자크숑 릴레징': 'Champagne Jacquesson Brut Millésimé',
  '(OT) 올리비에 귀요 샹볼 뮈지니 1등급 레 보드': "Domaine Olivier Guyot Chambolle-Musigny 1er Cru 'Les Baudes'",
  '도멘 A.F. 그로 본 로마네 끌로 드 라 퐁텐 (매그넘)': "Domaine A.-F. Gros Vosne-Romanée 'Clos de la Fontaine' 1.5L",
  '도멘 장테 팡시오 샤름 샹베르탱 그랑 크뤼 (매그넘)': 'Domaine Geantet-Pansiot Charmes-Chambertin Grand Cru 1.5L',
  '메종 카미유 지로 샹볼 뮈지니 1등급 레 제샹주': "Maison Camille Giroud Chambolle-Musigny 1er Cru 'Les Échanges'",
  '샤또 라플레르': 'Château Lafleur Pomerol',
  '샤또 앙젤루스': 'Château Angélus',
  '프랑수아 까리용 퓔리니 몽라셰': 'François Carillon Puligny-Montrachet',
  '볼랭저 그랑아네 1500ml': 'Champagne Bollinger La Grande Année 1.5L',
  '볼랭저 라그랑아네 750ml': 'Champagne Bollinger La Grande Année',
  '볼랭저 제임스 본드 007 750ml': 'Champagne Bollinger 007 Limited Edition',
  '메종 로슈 드 벨렌 퓔리니 몽라셰 1등급 레 폴라티에르': "Maison Roche de Bellene Puligny-Montrachet 1er Cru 'Les Folatières'",
  '샤또 디켐': "Château d'Yquem",
  '샤또 라피트 로칠드': 'Château Lafite Rothschild',
  '샤또 오존': 'Château Ausone',
  '샤또 페트뤼스': 'Pétrus (Pomerol)',
  '샤또 드 보까스텔, 샤또네프 뒤 빠쁘 루싼느 비에이유 비뉴': 'Château de Beaucastel Châteauneuf-du-Pape Roussanne VV',
  '샤또 드 보까스텔, 샤또네프 뒤 빠쁘 루즈': 'Château de Beaucastel Châteauneuf-du-Pape Rouge',
  '샤또 드 보까스텔, 샤또네프 뒤 빠쁘 루즈 1500ml': 'Château de Beaucastel Châteauneuf-du-Pape Rouge 1.5L',
  '샤또 드 보까스텔, 샤또네프 뒤 빠쁘 루즈 3000ml': 'Château de Beaucastel Châteauneuf-du-Pape Rouge 3.0L',
  '샤또 드 보까스텔, 오마쥬 자크 페랑 루즈': 'Château de Beaucastel Châteauneuf-du-Pape Hommage à Jacques Perrin',
  '샤또 뷰 샤또 세르땅': 'Vieux Château Certan',
  '샤또 파비': 'Château Pavie',
  '샤또 파비용 블랑': 'Pavillon Blanc du Château Margaux',
  'DRC 라 따쉬': 'Domaine de la Romanée-Conti La Tâche Grand Cru',
  'DRC 라 따쉬 그랑크루 750ml': 'Domaine de la Romanée-Conti La Tâche Grand Cru',
  'DRC, Corton': 'Domaine de la Romanée-Conti Corton Grand Cru',
  'DRC, Fine Bourgogne': 'Domaine de la Romanée-Conti Fine Bourgogne Eau-de-Vie',
  'DRC, Romanee st Vivant': 'Domaine de la Romanée-Conti Romanée-Saint-Vivant Grand Cru',
  '로마네 생 비방 그랑 크뤼750ml': 'Domaine de la Romanée-Conti Romanée-Saint-Vivant Grand Cru',
  '도멘 르플레브 룰리 프리미에 크뤼': 'Domaine Leflaive Rully 1er Cru',
  '메르소': 'Meursault Blanc',
  '샤또 트로타누아': 'Château Trotanoy',
  '꽁뜨 리제벨레르 볼로마네': 'Domaine du Comte Liger-Belair Vosne-Romanée',
  '륄리 1등급 블랑 라끌루': 'Rully 1er Cru Blanc "Les Cloux"',
  '륄리 1등급 블랑 몽빨레': 'Rully 1er Cru Blanc "Montpalais"',
  '부즈롱 알리고떼': 'Domaine de Villaine Bouzeron Aligoté',
  '부즈롱 알리고뗴': 'Domaine de Villaine Bouzeron Aligoté',
  '슈발리에 몽라쉐 그랜드 크루': 'Chevalier-Montrachet Grand Cru',
  '슈발리에 몽라쉐 레스 푸스래스': "Chevalier-Montrachet Grand Cru 'Les Demoiselles'",
  '부샤 슈발리에 몽라쉐 1500ml': 'Bouchard Père & Fils Chevalier-Montrachet Grand Cru 1.5L',
  'Bouchard Cor-Charl Grand Cru': 'Bouchard Père & Fils Corton-Charlemagne Grand Cru',
  'Bollinger Spectre James Bond 007 3L': 'Champagne Bollinger Spectre 007 Jeroboam 3.0L',
  'Capitain Gagnerot Corton Charlemagne Grand Cru White': 'Capitain-Gagnerot Corton-Charlemagne Grand Cru Blanc',
  '도메인 듀 꾸벙 샹볼 뮈지니 40 우브레': "Domaine du Couvent Chambolle-Musigny '40 Ouvrées'",
  '꼬뜨 드 뉘 빌라쥬 오 풀크': "Côte de Nuits-Villages 'Aux Fourches'",
  '뀌베 마르게릿': 'Domaine Jean-François Ganevat Cuvée Marguerite',
  '뀌베 마르게릿 1500ml': 'Domaine Jean-François Ganevat Cuvée Marguerite 1.5L',
  '루이 라투르 코통 샤를마뉴 그랑크뤼': 'Louis Latour Corton-Charlemagne Grand Cru',
  '막사네 뀌베 살리(블랑)': 'Marsannay Blanc Cuvée Saint-Urbain',
  '바슐레 모노 퓔리니 몽라셰 레 폴라티에르': "Domaine Bachelet-Monnot Puligny-Montrachet 1er Cru 'Les Folatières'",
  '볼랭저 B16': 'Champagne Bollinger B16 Brut Millésimé',
  '상볼 뮈지니 1등급 \'레 사름\'': "Chambolle-Musigny 1er Cru 'Les Charmes'",
  '샤또 베이슈벨': 'Château Beychevelle',
  '샤토 파프 클레망': 'Château Pape Clément',
  '아 베르제르,38-40 블랑 드 블랑 그랑 크뤼': 'A. Bergère 38-40 Blanc de Blancs Grand Cru Extra Brut',
  '쟝 마크 브와이요 풀리니 몽라세 프리미에 크뤼 삼 카네': "Jean-Marc Boillot Puligny-Montrachet 1er Cru 'Champ Canet'",
  '크리스탈 브뤼트': 'Louis Roederer Cristal Brut Champagne',
  '루이자도 몽라쉐 그랑크뤼': 'Louis Jadot Montrachet Grand Cru',
  '바따르 몽라쉐 750ml': 'Bâtard-Montrachet Grand Cru',
  '샤싼느 몽라쉐 레 마쥐르 750ml': "Chassagne-Montrachet 'Les Masures'",
  '크로스 데라 트루피에르 푸리그니 몬트라체 1크루 750ml': "Puligny-Montrachet 1er Cru 'Clos de la Truffière'",
  '푸리그니 몬트라체 750ml': 'Puligny-Montrachet Blanc',
  '퓔리니 몽라쉐 라 르블랑스 750ml': "Puligny-Montrachet 'La Rue aux Vaches'",
  'Francois d`Allaines, Chassagne-Montrachet 1er Cru `Les Chaumees`': "François d'Allaines Chassagne-Montrachet 1er Cru 'Les Chaumées'",
  '메르뀌리 레 몽토 (RED)': "Mercurey 'Les Montots' Rouge",
  '샤또 라 라퀸느': 'Château La Lagune (Haut-Médoc)',
  '에세조': 'Échezeaux Grand Cru',
  '리쉬부르': 'Richebourg Grand Cru',
  '보스네 로마네': 'Vosne-Romanée',
  '부르고뉴 레 끌루 에메': "Domaine de Villaine Bourgogne Côte Chalonnaise 'Les Clous Aimé'"
};

function getWineEnglishName(koreanName) {
  if (!koreanName) return '';
  const trimmed = koreanName.trim();
  
  if (MASTER_WINE_DICTIONARY[trimmed]) {
    return MASTER_WINE_DICTIONARY[trimmed];
  }
  for (const [k, v] of Object.entries(MASTER_WINE_DICTIONARY)) {
    if (trimmed.includes(k)) return v;
  }
  
  const matchEn = trimmed.match(/\(([^)]*[a-zA-Z]{3,}[^)]*)\)/);
  if (matchEn) return matchEn[1].trim();

  return '';
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('파일이 선택되지 않았습니다.'));

    let objectUrl;
    try {
      objectUrl = URL.createObjectURL(file);
    } catch (e) {
      return reject(new Error('파일을 읽을 수 없습니다.'));
    }

    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 450;
        const MAX_HEIGHT = 450;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width = Math.round((width * MAX_HEIGHT) / height);
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('이미지 디코딩에 실패했습니다.'));
    };

    img.src = objectUrl;
  });
}

function mapFromDb(row, existingWine = null) {
  const kName = row.name || '';
  const dictName = getWineEnglishName(kName);
  
  const isLegacy = row.english_name && (row.english_name.endsWith('Wine') || /[가-힣]/.test(row.english_name));
  const enName = (!row.english_name || isLegacy) ? (dictName || '') : row.english_name.trim();

  const image = row.custom_image || (existingWine ? existingWine.customImage : null);

  return {
    id: Number(row.id),
    country: row.country,
    name: kName,
    englishName: enName,
    vintage: row.vintage,
    rack: row.rack,
    inQty: row.in_qty,
    outQty: row.out_qty,
    currentQty: row.current_qty,
    status: row.status,
    note: row.note,
    customImage: image,
    boxes: Array.isArray(row.boxes) ? row.boxes : null,
  };
}

export default function App({ member }) {
  const isAdmin = member.role === 'admin';
  // 재고를 고칠 수 있는 사람: 관리자 + 관리자가 허락한 팀원. 나머지는 보기 전용 (서버도 같은 규칙으로 막아요)
  const canEdit = isAdmin || !!member.can_edit;
  const needEdit = () => {
    if (canEdit) return true;
    alert('보기 전용 계정이에요. 재고를 고치려면 관리자에게 권한을 요청해 주세요.');
    return false;
  };
  const [loadError, setLoadError] = useState('');
  const [logFilter, setLogFilter] = useState('');
  const [hasMoreLogs, setHasMoreLogs] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [undoing, setUndoing] = useState(null);
  const [stockData, setStockData] = useState([]);
  // 층 탭: 2층 와인창고 / 4층 식당 셀러 (마지막으로 본 탭을 기억)
  const [floor, setFloor] = useState(() => {
    try { const v = localStorage.getItem('wine.floor'); return FLOOR_IDS.includes(v) ? v : '2F'; } catch { return '2F'; }
  });
  const [showBulkAdd, setShowBulkAdd] = useState(false);
  const [showTemplateImport, setShowTemplateImport] = useState(false);
  const [showEnglishBulk, setShowEnglishBulk] = useState(false);
  const [showPhotoBulk, setShowPhotoBulk] = useState(false);
  const [bulkPrefill, setBulkPrefill] = useState(null); // 사진 목록 인식 결과로 채운 붙여넣기 내용
  const [scanState, setScanState] = useState({ busy: false, info: '', warn: '' });
  const scanInputRef = useRef(null);
  const [historyLogs, setHistoryLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRack, setSelectedRack] = useState('전체');
  const [photoFilter, setPhotoFilter] = useState('전체'); // 전체 · 있음 · 없음 (같은 와인 묶음 기준)
  const [selectedCountry, setSelectedCountry] = useState('전체');
  const [vintageFrom, setVintageFrom] = useState('');
  const [vintageTo, setVintageTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('전체');
  const [sortBy, setSortBy] = useState('rack');
  const [selection, setSelection] = useState(null); // { key, rowId }
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerTerm, setPickerTerm] = useState('');
  const [showBackups, setShowBackups] = useState(false);
  const [stockTake, setStockTake] = useState(null); // 재고 실사 창: { filter }
  const [showBoxLabels, setShowBoxLabels] = useState(false);
  const [showCheckPanel, setShowCheckPanel] = useState(false);
  const [acks, setAcks] = useState(() => new Map()); // 점검 확인 완료 기록 (signature → 기록)
  const [acksAvailable, setAcksAvailable] = useState(false);
  const [toast, setToast] = useState('');
  const isWide = useMediaQuery('(min-width: 1280px)');
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const fileInputRef = useRef(null);
  const toastTimer = useRef(null);
  const [showLogModal, setShowLogModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  
  const [zoomedWine, setZoomedWine] = useState(null);
  const [editingImageWine, setEditingImageWine] = useState(null);
  const [inputImageUrl, setInputImageUrl] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  
  const [editingRackWine, setEditingRackWine] = useState(null);
  const [newSelectedRack, setNewSelectedRack] = useState('1번랙');
  const [customNewRack, setCustomNewRack] = useState('');

  const [editingEnglishWine, setEditingEnglishWine] = useState(null);
  const [inputEnglishName, setInputEnglishName] = useState('');
  const [inputKoreanName, setInputKoreanName] = useState('');

  const [editingNoteWine, setEditingNoteWine] = useState(null);
  const [inputNote, setInputNote] = useState('');

  const [editingVintageWine, setEditingVintageWine] = useState(null);
  const [inputVintage, setInputVintage] = useState('');

  const [diffModalData, setDiffModalData] = useState(null);

  const [newWineForm, setNewWineForm] = useState({
    country: '프랑스',
    name: '',
    englishName: '',
    vintage: 'NV',
    rack: '1번랙',
    customRack: '',
    qty: 1,
    note: '',
  });

  // 와인 추가 창을 열 때 보관 위치 기본값을 지금 층에 맞춰요
  useEffect(() => {
    if (!showAddModal) return;
    setScanState({ busy: false, info: '', warn: '' });
    setNewWineForm(f => ({
      ...f,
      rack: floor !== '2F' ? floorRack(floor) : (floorOf(f.rack) !== '2F' ? '1번랙' : f.rack),
    }));
  }, [showAddModal, floor]);

  useEffect(() => {
    async function initData() {
      setLoading(true);
      const { data: dbWines, error } = await supabase.from('wines').select('*').order('id', { ascending: false });
      const { data: dbLogs, error: logsError } = await supabase.from('wine_logs').select('*').order('created_at', { ascending: false }).order('log_id').limit(100);

      if (logsError) setLoadError('변경 이력을 불러오지 못했어요. 새로고침해 주세요.');
      if (error) setLoadError('재고를 불러오지 못했어요. 연결을 확인하고 새로고침해 주세요.');
      if (dbLogs) {
        setHasMoreLogs(dbLogs.length === 100);
        setHistoryLogs(dbLogs.map(l => ({
          logId: l.log_id,
          time: l.time,
          wineId: Number(l.wine_id),
          name: l.name,
          vintage: l.vintage,
          rack: l.rack,
          country: l.country,
          changeType: l.change_type,
          delta: l.delta,
          prevQty: l.prev_qty,
          newQty: l.new_qty,
          reason: l.reason,
          actorName: l.actor_name || '로그인 도입 전',
          canUndo: !!l.before_data && !!l.after_data,
          undoOf: l.undo_of
        })));
      }

      if (dbWines && dbWines.length > 0) {
        setStockData(dbWines.map(r => mapFromDb(r)));
      } else {
        setStockData([]);
      }
      setLoading(false);
    }

    initData();

    const channel = supabase
      .channel('realtime-wine-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wines' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          setStockData(prev => [mapFromDb(payload.new), ...prev.filter(item => item.id !== Number(payload.new.id))]);
        } else if (payload.eventType === 'UPDATE') {
          setStockData(prev => prev.map(item => {
            if (item.id === Number(payload.new.id)) {
              return mapFromDb(payload.new, item);
            }
            return item;
          }));
        } else if (payload.eventType === 'DELETE') {
          setStockData(prev => prev.filter(item => item.id !== Number(payload.old.id)));
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wine_logs' }, (payload) => {
        const l = payload.new;
        setHistoryLogs(prev => [{
          logId: l.log_id,
          time: l.time,
          wineId: Number(l.wine_id),
          name: l.name,
          vintage: l.vintage,
          rack: l.rack,
          country: l.country,
          changeType: l.change_type,
          delta: l.delta,
          prevQty: l.prev_qty,
          newQty: l.new_qty,
          reason: l.reason,
          actorName: l.actor_name || '로그인 도입 전',
          canUndo: !!l.before_data && !!l.after_data,
          undoOf: l.undo_of
        }, ...prev]);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const loadOlderLogs = async () => {
    if (loadingLogs) return;
    setLoadingLogs(true);
    try {
      const limit = historyLogs.length + 100;
      const all = [];
      for (let from = 0; from < limit; from += 500) {
        const { data, error } = await supabase.from('wine_logs').select('*').order('created_at', { ascending: false }).order('log_id').range(from, Math.min(from + 499, limit - 1));
        if (error) throw error;
        all.push(...data);
        if (data.length < Math.min(500, limit - from)) break;
      }
      setHasMoreLogs(all.length === limit);
      setHistoryLogs(all.map(l => ({ logId:l.log_id,time:l.time,wineId:Number(l.wine_id),name:l.name,vintage:l.vintage,rack:l.rack,country:l.country,changeType:l.change_type,delta:l.delta,prevQty:l.prev_qty,newQty:l.new_qty,reason:l.reason,actorName:l.actor_name || '로그인 도입 전',canUndo:!!l.before_data && !!l.after_data,undoOf:l.undo_of })));
    } catch { alert('이전 기록을 불러오지 못했어요. 다시 시도해 주세요.'); }
    finally { setLoadingLogs(false); }
  };

  // 입고(+)/출고(-) 기록. 성공하면 true를 돌려줍니다.
  // noteChange: { prev, next } — 박스 병 수가 바뀌면 메모도 함께 바꿔요 (이력 한 줄로 남도록 DB 함수 하나로)
  // boxChange: { expected, next, note? } — 박스 병 수가 바뀌면 박스 칸도 함께 (이력 한 줄)
  const handleQtyChange = async (id, delta, reason = '수동 조정', boxChange = null) => {
    if (!Number.isInteger(delta) || !delta) return false;
    let { data, error } = boxChange
      ? await supabase.rpc('change_wine_quantity_boxes', {
        p_wine_id: id, p_delta: delta, p_reason: reason,
        p_expected_boxes: boxChange.expected ?? null, p_boxes: boxChange.next ?? null, p_note: boxChange.note ?? null,
      })
      : await supabase.rpc('change_wine_quantity', { p_wine_id: id, p_delta: delta, p_reason: reason });
    // 서버에 박스 함수가 아직 없으면: 수량만 기록해요
    if (boxChange && error && (error.code === 'PGRST202' || /could not find the function/i.test(error.message || ''))) {
      ({ data, error } = await supabase.rpc('change_wine_quantity', { p_wine_id: id, p_delta: delta, p_reason: reason }));
      if (!error) showToast('수량은 기록했어요. 박스 병 수는 서버 준비 뒤에 반영돼요.');
    }
    if (error) {
      alert(error.message || '저장하지 못했어요. 다시 시도해 주세요.');
      return false;
    }
    setStockData(prev => prev.map(w => w.id === id ? mapFromDb(data) : w));
    return true;
  };

  // 박스 칸으로 저장할 값: 박스 칸이 없던 와인이면 메모에서 읽은 박스로 시작하고, 메모의 위치 글은 빼요
  const boxBase = (row) => ({
    expected: hasBoxes(row) ? row.boxes : null,
    entries: boxesOf(row),
    note: hasBoxes(row) ? null : (legacyBoxes(row).length ? stripPlaceFromNote(row) : null),
  });

  // spot: 고른 박스 칸 ({ place, box }) — 없으면 박스와 상관없이 수량만
  const handleRecord = async (row, type, qty, purpose, detail, spot = null) => {
    const label = type === 'out' ? '출고' : '입고';
    const delta = type === 'out' ? -qty : qty;
    const reason = [label, spot ? boxLabel(spot) : '', purpose, detail].filter(Boolean).join(' · ');
    let boxChange = null;
    if (spot) {
      const base = boxBase(row);
      const next = addToSpot(base.entries, spot, delta);
      if (next === null) { alert(`${boxLabel(spot)}에는 그만큼 없어요. 박스 병 수를 확인해 주세요.`); return false; }
      boxChange = { expected: base.expected, next, note: base.note };
    }
    const ok = await handleQtyChange(row.id, delta, reason, boxChange);
    if (ok) showToast(`${row.name} ${row.vintage} · ${label} ${qty}병 기록됨`);
    return ok;
  };

  // 몇 줄만 서버에서 다시 읽어 화면에 반영 (옮기기 · 박스 고치기 뒤)
  const refreshRows = async (ids) => {
    const { data } = await supabase.from('wines').select('*').in('id', ids);
    if (!data) return;
    setStockData(prev => {
      const fresh = new Map(data.map(r => [Number(r.id), r]));
      const known = new Set(prev.map(w => w.id));
      const next = prev.map(w => (fresh.has(w.id) ? mapFromDb(fresh.get(w.id), w) : w));
      data.forEach(r => { if (!known.has(Number(r.id))) next.unshift(mapFromDb(r)); });
      return next;
    });
  };

  // 와인 옮기기: fromSpot(박스) → toRack(보관위치) · toSpot(층·렉·바닥 + 박스)
  const handleMove = async ({ row, qty, fromSpot, toRack, toSpot, memo }) => {
    const src = boxBase(row);
    if (src.note !== null) { alert('이 와인은 박스 정보가 아직 메모에 있어요. 먼저 \'박스 정보 옮기기\'를 해 주세요.'); return false; }
    let srcNext = fromSpot ? addToSpot(src.entries, fromSpot, -qty) : src.entries.map(e => ({ ...e }));
    if (srcNext === null) { alert(`${boxLabel(fromSpot)}에는 그만큼 없어요.`); return false; }
    const same = toRack === row.rack;
    let dst = null; let dstNext = null; let dstExpected = null;
    if (same) {
      if (!toSpot) { alert('같은 보관위치 안에서는 옮길 박스(층·박스 번호)를 적어 주세요.'); return false; }
      srcNext = addToSpot(srcNext, toSpot, qty);
    } else {
      dst = stockData.find(w => w.id !== row.id && w.name === row.name && String(w.vintage) === String(row.vintage) && w.rack === toRack) || null;
      const dstEntries = dst ? boxesOf(dst) : [];
      dstExpected = dst && hasBoxes(dst) ? dst.boxes : null;
      dstNext = toSpot ? addToSpot(dstEntries, toSpot, qty) : (dst ? (hasBoxes(dst) ? dst.boxes : null) : null);
    }
    const where = [rackLabel(toRack), toSpot ? boxLabel(toSpot) : ''].filter(Boolean).join(' ');
    const reason = ['이동', `${fromSpot ? boxLabel(fromSpot) : rackLabel(row.rack)} → ${where}`, `${qty}병`, memo].filter(Boolean).join(' · ');
    const { data, error } = await supabase.rpc('move_wine_bottles', {
      p_from_id: row.id, p_qty: qty, p_to_rack: toRack,
      p_src_expected: src.expected, p_src_boxes: srcNext.length ? srcNext : (src.expected === null && !fromSpot ? null : []),
      p_dst_id: dst ? dst.id : null, p_dst_expected: dstExpected, p_dst_boxes: dstNext,
      p_reason: reason,
    });
    if (error) { alert(error.message || '옮기지 못했어요. 다시 시도해 주세요.'); return false; }
    await refreshRows([data.from_id, data.to_id]);
    showToast(`${row.name} ${row.vintage} · ${qty}병 옮김 → ${where}`);
    return true;
  };

  // 박스 고치기: 한 와인의 박스 칸 목록을 저장
  const handleSaveBoxes = async (row, entries) => {
    const base = boxBase(row);
    const item = { id: row.id, expected_boxes: base.expected, boxes: entries };
    if (base.note !== null) { item.expected_note = row.note || ''; item.note = base.note; }
    const { data, error } = await supabase.rpc('set_wine_boxes', { p_items: [item], p_reason: '박스 고치기' });
    if (error) { alert(error.message || '저장하지 못했어요.'); return false; }
    if (data?.skipped?.length) { alert('그사이 다른 사람이 이 와인을 바꿨어요. 새로고침 후 다시 해 주세요.'); return false; }
    await refreshRows([row.id]);
    showToast('박스 정보를 저장했어요');
    return true;
  };

  // 재고 실사 반영: 와인 줄마다 차이를 묶어 이력 한 줄로. 센 뒤에 그 칸이 바뀐 와인은 건너뛰어요.
  const handleStockTakeApply = async (diffs) => {
    const d0 = new Date();
    const day = `${d0.getMonth() + 1}/${d0.getDate()}`;
    let backupId = null;
    const bk = await supabase.rpc('create_wine_backup', { p_reason: `재고 실사 반영 전 (${floorLabel(floor)})`, p_kind: 'manual' });
    if (!bk.error) backupId = bk.data;
    const skipped = []; const failed = []; const okIds = [];
    for (const g of groupByRow(diffs)) {
      const row = stockData.find((w) => w.id === g.rowId);
      const title = row ? `${row.name} ${row.vintage}` : `${g.list[0].item.name} ${g.list[0].item.vintage}`;
      if (!row || g.list.some((d) => expectedNow(row, d.spot, d.item.loose) !== d.item.expected)) { skipped.push(title); continue; }
      const base = boxBase(row);
      let next = base.entries;
      let boxChanged = false;
      for (const d of g.list) {
        if (d.item.loose) continue;
        next = next && addToSpot(next, d.spot, d.delta);
        boxChanged = true;
      }
      if (next === null) { failed.push(`${title} (박스 병 수가 맞지 않아요)`); continue; }
      const where = (d) => (d.spot.box || d.spot.place ? boxLabel(d.spot) : rackLabel(d.spot.rack));
      const reason = `재고 실사 ${day} · ${g.list.map((d) => `${where(d)} ${d.item.expected}→${d.counted}`).join(', ')}`;
      let res;
      if (g.delta !== 0) {
        res = boxChanged
          ? await supabase.rpc('change_wine_quantity_boxes', { p_wine_id: row.id, p_delta: g.delta, p_reason: reason, p_expected_boxes: base.expected, p_boxes: next, p_note: base.note })
          : await supabase.rpc('change_wine_quantity', { p_wine_id: row.id, p_delta: g.delta, p_reason: reason });
      } else {
        const item = { id: row.id, expected_boxes: base.expected, boxes: next };
        if (base.note !== null) { item.expected_note = row.note || ''; item.note = base.note; }
        res = await supabase.rpc('set_wine_boxes', { p_items: [item], p_reason: reason });
        if (!res.error && res.data?.skipped?.length) { skipped.push(title); continue; }
      }
      if (res.error) {
        if (/먼저|바꿨/.test(res.error.message || '')) skipped.push(title);
        else failed.push(`${title} (${res.error.message || '저장 실패'})`);
        continue;
      }
      okIds.push(row.id);
    }
    if (okIds.length) await refreshRows(okIds);
    return { applied: okIds.length, skipped, failed, backupId };
  };

  const showToast = (msg) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  };

  const handleSaveRackChange = async () => {
    if (!editingRackWine) return;
    const finalRack = newSelectedRack === '직접입력' ? (customNewRack.trim() || '미지정') : newSelectedRack;
    const prevRack = editingRackWine.rack;
    if (prevRack === finalRack) {
      setEditingRackWine(null);
      return;
    }

    const { error: rackError } = await supabase.from('wines').update({ rack: finalRack }).eq('id', editingRackWine.id);
    if (rackError) { alert(rackError.message); return; }

    setEditingRackWine(null);
    setCustomNewRack('');
  };

  const handleSaveEnglishName = async () => {
    if (!editingEnglishWine) return;
    const targetId = editingEnglishWine.id;
    // 같은 와인의 다른 빈티지에도 함께 적용 (빈티지별로 묶어 보여주기 때문)
    const targetIds = editingEnglishWine.groupIds && editingEnglishWine.groupIds.length
      ? editingEnglishWine.groupIds
      : [targetId];
    const trimmed = inputEnglishName.trim();
    const koName = inputKoreanName.trim() || editingEnglishWine.name;
    // 한글명은 바뀐 경우에만 함께 저장 (그룹 안 빈티지들의 한글명을 하나로 맞춰요)
    const changes = { english_name: trimmed };
    if (koName !== editingEnglishWine.name) changes.name = koName;

    const { error } = await supabase.from('wines').update(changes).in('id', targetIds);
    if (error) { alert(error.message); return; }

    setStockData(prev => prev.map(w => targetIds.includes(w.id)
      ? { ...w, englishName: trimmed, ...(changes.name ? { name: koName } : {}) }
      : w));
    if (zoomedWine && targetIds.includes(zoomedWine.id)) {
      setZoomedWine(prev => ({ ...prev, englishName: trimmed, ...(changes.name ? { name: koName } : {}) }));
    }

    setEditingEnglishWine(null);
    setInputEnglishName('');
    setInputKoreanName('');

  };

  const handleSaveNote = async () => {
    if (!editingNoteWine) return;
    const targetId = editingNoteWine.id;
    const trimmed = inputNote.trim();
    const prevNote = editingNoteWine.note || '';
    if (prevNote === trimmed) {
      setEditingNoteWine(null);
      return;
    }

    const { error } = await supabase.from('wines').update({ note: trimmed }).eq('id', targetId);
    if (error) { alert(error.message); return; }

    setStockData(prev => prev.map(w => w.id === targetId ? { ...w, note: trimmed } : w));
    if (zoomedWine && zoomedWine.id === targetId) {
      setZoomedWine(prev => ({ ...prev, note: trimmed }));
    }

    setEditingNoteWine(null);
    setInputNote('');

  };

  const handleSaveVintage = async () => {
    if (!editingVintageWine) return;
    const targetId = editingVintageWine.id;
    const trimmed = inputVintage.trim() || 'NV';
    const prevVintage = editingVintageWine.vintage || 'NV';
    if (prevVintage === trimmed) {
      setEditingVintageWine(null);
      return;
    }

    const { error } = await supabase.from('wines').update({ vintage: trimmed }).eq('id', targetId);
    if (error) { alert(error.message); return; }

    setStockData(prev => prev.map(w => w.id === targetId ? { ...w, vintage: trimmed } : w));
    if (zoomedWine && zoomedWine.id === targetId) {
      setZoomedWine(prev => ({ ...prev, vintage: trimmed }));
    }

    setEditingVintageWine(null);
    setInputVintage('');

  };

  const handleAddNewWine = async (e) => {
    e.preventDefault();
    if (!newWineForm.name.trim()) return;

    const targetRack = newWineForm.rack === '직접입력' 
      ? (newWineForm.customRack.trim() || '미지정') 
      : newWineForm.rack;
    
    // Separate simultaneous additions without depending on another client's snapshot.
    const newWineId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    const initialQty = Math.max(1, Number(newWineForm.qty) || 1);
    const kName = newWineForm.name.trim();
    const enName = newWineForm.englishName.trim() || getWineEnglishName(kName);

    const newWineDb = {
      id: newWineId,
      country: newWineForm.country,
      name: kName,
      english_name: enName,
      vintage: newWineForm.vintage.trim() || 'NV',
      rack: targetRack,
      in_qty: initialQty,
      out_qty: 0,
      current_qty: initialQty,
      status: '정상',
      note: newWineForm.note.trim(),
      custom_image: newWineForm.image || null,
    };

    const { error: addError } = await supabase.from('wines').insert([newWineDb]);
    if (addError) { alert('등록하지 못했어요: ' + addError.message); return; }

    setNewWineForm({ country: '프랑스', name: '', englishName: '', vintage: 'NV', rack: '1번랙', customRack: '', qty: 1, note: '', image: null });
    setScanState({ busy: false, info: '', warn: '' });
    setShowAddModal(false);
  };

  // 📷 사진으로 채우기: 여러 장 가능 (앞면·뒷면은 한 병으로 묶여요).
  // 와인 1개면 칸을 채우고, 여러 개거나 목록 사진이면 '한 번에 등록'으로 넘겨요.
  const handleScanPhoto = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const tooMany = files.length > MAX_SCAN_PHOTOS;
    const picked = files.slice(0, MAX_SCAN_PHOTOS);
    setScanState({ busy: true, info: '', warn: '' });
    try {
      const result = await scanWinePhotos(picked);
      const wines = result.wines || [];
      if (!wines.length) { setScanState({ busy: false, info: '', warn: '사진에서 와인을 찾지 못했어요. 라벨이 잘 보이게 다시 찍어 주세요.' }); return; }
      // 대표 사진(앞면)을 와인 사진으로 저장할 수 있게 줄여 둬요
      const thumbs = {};
      for (const w of wines) {
        const n = w.front_photo || w.photos?.[0] || (picked.length === 1 && result.kind !== 'list' ? 1 : 0);
        if (n && !thumbs[n]) { try { thumbs[n] = await compressImageFile(picked[n - 1]); } catch { /* 사진 없이도 등록돼요 */ } }
      }
      const thumbOf = (w) => thumbs[w.front_photo || w.photos?.[0] || (picked.length === 1 && result.kind !== 'list' ? 1 : 0)] || null;
      const extra = tooMany ? ` 사진은 한 번에 ${MAX_SCAN_PHOTOS}장까지라 앞의 ${MAX_SCAN_PHOTOS}장만 읽었어요.` : '';

      if (wines.length > 1 || result.kind === 'list') {
        const images = {};
        const lines = wines.map(w => {
          const same = matchExisting(w, stockData);
          const name = same?.name || w.name_ko || w.name_en;
          const vintage = w.vintage || 'NV';
          const img = thumbOf(w);
          if (img) images[`${name}__${vintage}`] = img;
          return [name, vintage, w.quantity || 1, same?.country || w.country, same?.englishName || w.name_en].join('\t');
        });
        const unsure = wines.filter(w => w.confidence !== 'high' || w.unsure).map(w => `${w.name_ko || w.name_en}${w.unsure ? ` (${w.unsure})` : ''}`);
        setBulkPrefill({
          text: lines.join('\n'),
          images,
          notice: `사진 ${picked.length}장에서 와인 ${wines.length}개를 읽었어요. 등록 전에 이름·빈티지·수량을 확인해 주세요.${extra}${unsure.length ? ` 확인 필요: ${unsure.slice(0, 6).join(', ')}${unsure.length > 6 ? ' …' : ''}` : ''}`,
        });
        setScanState({ busy: false, info: '', warn: '' });
        setShowBulkAdd(true);
        return;
      }
      const w = wines[0];
      const same = matchExisting(w, stockData);
      setNewWineForm(f => ({
        ...f,
        name: same?.name || w.name_ko || w.name_en,
        englishName: same?.englishName || w.name_en,
        vintage: w.vintage || f.vintage || 'NV',
        country: same?.country || w.country || f.country,
        qty: w.quantity > 1 ? w.quantity : f.qty,
        note: w.bottle && !f.note ? w.bottle : f.note,
        image: thumbOf(w),
      }));
      const notes = [];
      if (picked.length > 1) notes.push(`사진 ${picked.length}장을 한 병으로 읽었어요.`);
      if (same) notes.push('이미 있는 와인이라 같은 이름으로 맞췄어요.');
      if (!w.vintage) notes.push('빈티지가 안 보여서 비워 뒀어요.');
      setScanState({
        busy: false,
        info: `사진에서 읽었어요. 맞는지 확인하고 등록을 눌러 주세요. ${notes.join(' ')}${extra}`.trim(),
        warn: w.confidence !== 'high' || w.unsure ? `확실하지 않아요${w.unsure ? `: ${w.unsure}` : ''}` : '',
      });
    } catch (err) {
      setScanState({ busy: false, info: '', warn: err.message || '사진 인식에 실패했어요.' });
    }
  };

  // 여러 와인 한 번에 등록 (붙여넣기). 한 번에 넣어도 이력은 와인마다 내 이름으로 남아요.
  const handleBulkAdd = async ({ rows, rack, note }) => {
    const base = Date.now() * 1000;
    const records = rows.map((r, i) => ({
      id: base + i,
      country: r.country,
      name: r.name,
      english_name: r.englishName || getWineEnglishName(r.name),
      vintage: r.vintage,
      rack,
      in_qty: r.qty,
      out_qty: 0,
      current_qty: r.qty,
      status: '정상',
      note,
      custom_image: r.image || null,
    }));
    const { error } = await supabase.from('wines').insert(records);
    if (error) throw new Error('등록하지 못했어요: ' + error.message);
    setShowBulkAdd(false);
    setShowAddModal(false);
    showToast(`${records.length}종 · ${records.reduce((s, r) => s + r.current_qty, 0)}병을 등록했어요`);
  };

  // 엑셀 양식으로 등록: 새 와인은 한 번에 등록, 같은 위치에 이미 있는 와인은 수량을 더해요(입고 기록 · 박스 병 수도).
  const handleTemplateImport = async ({ newRows, addRows }) => {
    const enByName = new Map();
    const countryByName = new Map();
    stockData.forEach(w => {
      if (w.englishName && !enByName.has(w.name)) enByName.set(w.name, w.englishName);
      if (w.country && !countryByName.has(w.name)) countryByName.set(w.name, w.country);
    });
    const base = Date.now() * 1000;
    const records = newRows.map((r, i) => ({
      id: base + i,
      country: r.country || countryByName.get(r.name) || '기타',
      name: r.name,
      english_name: r.english || enByName.get(r.name) || getWineEnglishName(r.name),
      vintage: r.vintage,
      rack: r.rack,
      in_qty: r.qty,
      out_qty: 0,
      current_qty: r.qty,
      status: '정상',
      note: r.note,
      custom_image: null,
      boxes: r.boxes && r.boxes.length ? r.boxes.map(b => ({ place: null, box: b.no, qty: b.qty })) : null,
    }));
    if (records.length) {
      const { error } = await supabase.from('wines').insert(records);
      if (error) throw new Error('등록하지 못했어요: ' + error.message);
    }
    let added = 0;
    const failed = [];
    for (const { row, target } of addRows) {
      let boxChange = null;
      if (row.boxes.length) {
        const base = boxBase(target);
        let next = base.entries;
        row.boxes.forEach(b => { next = addToSpot(next, { place: null, box: b.no }, b.qty) || next; });
        boxChange = { expected: base.expected, next, note: base.note };
      }
      const ok = await handleQtyChange(target.id, row.qty, ['입고 · 엑셀 양식', row.note].filter(Boolean).join(' · '), boxChange);
      if (ok) added += 1; else failed.push(`${row.name} ${row.vintage}`);
    }
    setShowTemplateImport(false);
    const bottles = records.reduce((s, r) => s + r.current_qty, 0);
    showToast(`새로 ${records.length}종 · ${bottles}병 등록${addRows.length ? `, ${added}종 수량 더함` : ''}${failed.length ? ` (못 더한 와인: ${failed.join(', ')})` : ''}`);
  };

  // 영문명 한꺼번에 고치기 (관리자). 와인명마다 한 번씩 저장해서 이력도 와인마다 남아요.
  const handleEnglishBulk = async (changes) => {
    let done = 0;
    for (const c of changes) {
      const { error } = await supabase.from('wines').update({ english_name: c.english }).in('id', c.ids);
      if (error) throw new Error(`${done}종까지 저장했어요. '${c.name}'에서 멈췄어요: ${error.message}`);
      setStockData(prev => prev.map(w => c.ids.includes(w.id) ? { ...w, englishName: c.english } : w));
      done += 1;
    }
    setShowEnglishBulk(false);
    showToast(`${done}종의 영문명을 저장했어요`);
  };
  const openEnglishBulk = () => isAdmin ? setShowEnglishBulk(true) : alert('영문명 한꺼번에 고치기는 관리자만 할 수 있어요.');

  // 사진 한꺼번에 붙이기: 와인 하나씩 저장해서 이력도 와인마다 남아요
  const handleBulkPhoto = async (row, image) => {
    const { error } = await supabase.from('wines').update({ custom_image: image }).eq('id', row.id);
    if (error) throw new Error(`${row.name} ${row.vintage}에서 멈췄어요: ${error.message}`);
    setStockData(prev => prev.map(w => w.id === row.id ? { ...w, customImage: image } : w));
  };

  const handleSaveImage = async (imgData) => {
    if (!editingImageWine) return;
    const targetId = editingImageWine.id;

    setStockData(prev => prev.map(item => item.id === targetId ? { ...item, customImage: imgData } : item));
    setZoomedWine(prev => (prev && prev.id === targetId ? { ...prev, customImage: imgData } : prev));
    
    setEditingImageWine(null);
    setInputImageUrl('');

    try {
      const { error } = await supabase
        .from('wines')
        .update({ custom_image: imgData })
        .eq('id', targetId);

      if (error) {
        console.error('사진 클라우드 저장 실패:', error);
        alert(`사진 저장에 실패했습니다: ${error.message}`);
      }
    } catch (err) {
      console.error('사진 저장 예외 발생:', err);
      alert('네트워크 연결 문제로 사진 저장에 실패했습니다.');
    }
  };

  const handleImageFileUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    setIsUploadingImage(true);
    try {
      const compressedDataUrl = await compressImageFile(file);
      await handleSaveImage(compressedDataUrl);
    } catch (err) {
      console.error('이미지 처리 오류:', err);
      alert('사진을 처리하지 못했습니다: ' + (err.message || '지원되지 않는 이미지 형식이거나 용량이 너무 큽니다.'));
    } finally {
      setIsUploadingImage(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleUndo = async (log) => {
    if (!needEdit()) return;
    if (undoing || !window.confirm('이 변경을 되돌릴까요? 원래 기록은 보존되고 내 이름으로 되돌리기 기록이 추가됩니다.')) return;
    setUndoing(log.logId);
    try {
      const { error } = await supabase.rpc('undo_wine_change', { p_log_id: log.logId });
      if (error) alert(error.message);
      else showToast('변경을 되돌리고 이력을 추가했어요.');
    } finally { setUndoing(null); }
  };

  // [핵심 해결] ArrayBuffer 기반 초고속 안전 엑셀 파싱 및 컬럼 자동 매핑
  const handleFileUpload = async (e) => {
    if (!isAdmin) { alert('엑셀 일괄 변경은 관리자만 할 수 있어요.'); return; }
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    setLoading(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        const sheetName = wb.SheetNames.includes('와인재고현황') ? '와인재고현황' : wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];
        const rawData = XLSX.utils.sheet_to_json(ws, { header: 1 });

        if (!rawData || rawData.length === 0) {
          alert('엑셀 파일에 데이터가 없습니다.');
          setLoading(false);
          return;
        }

        // 헤더 행 자동 감지 (어떤 형태든 '와인' 글자가 들어간 행을 헤더로 식별)
        let headerIdx = rawData.findIndex(r => 
          Array.isArray(r) && r.some(cell => {
            const str = String(cell || '').trim();
            return str.includes('와인명') || str.includes('와인이름') || str.includes('상품명');
          })
        );
        if (headerIdx === -1) headerIdx = 0;

        const headerRow = rawData[headerIdx] || [];
        const findCol = (keywords, defaultIdx) => {
          const idx = headerRow.findIndex(cell => {
            const str = String(cell || '').trim();
            return keywords.some(k => str.includes(k));
          });
          return idx !== -1 ? idx : defaultIdx;
        };

        const colCountry = findCol(['원산지', '국가', '생산국'], 0);
        const colName = findCol(['와인명', '와인이름', '상품명', '한글명'], 1);
        const colVintage = findCol(['빈티지', 'vintage', '연도'], 2);
        const colRack = findCol(['보관위치', '위치', '랙', 'rack'], 3);
        const colInQty = findCol(['총 입고량', '입고량', '입고'], 4);
        const colOutQty = findCol(['총 출고량', '출고량', '출고'], 5);
        const colCurrentQty = findCol(['현재고', '재고', '수량'], 6);
        const colNote = findCol(['비고', '메모'], 8);
        const colImage = findCol(['이미지', '사진', 'image'], 9);
        const colEnglish = findCol(['영문명', '영문', 'english'], 10);

        const rows = rawData.slice(headerIdx + 1);
        const excelRows = rows
          .filter(r => r && r[colName] && String(r[colName]).trim() !== '' && !String(r[colName]).includes('와인명'))
          .map((r) => ({
            country: String(r[colCountry] || '기타').trim(),
            name: String(r[colName] || '').trim(),
            vintage: String(r[colVintage] || 'NV').trim(),
            rack: String(r[colRack] || '미지정').trim(),
            inQty: Number(r[colInQty]) || Number(r[colCurrentQty]) || 0,
            outQty: Number(r[colOutQty]) || 0,
            currentQty: Number(r[colCurrentQty]) || 0,
            note: String(r[colNote] || '').trim(),
            customImage: r[colImage] ? String(r[colImage]).trim() : null,
            englishName: r[colEnglish] ? String(r[colEnglish]).trim() : null
          }))
          // 4층 탭에서 올린 엑셀은 위치가 비어 있거나 2층 랙이어도 4층 셀러로 넣어요
          // (삼도빌딩 ↔ 삼도빌딩 재고없음은 같은 건물이라 그대로 둬서 옮길 수 있어요)
          .map((x) => (floor !== '2F' && !sameSite(floorOf(x.rack), floor) ? { ...x, rack: floorRack(floor) } : x));

        if (excelRows.length === 0) {
          alert('유효한 와인 행을 찾지 못했습니다. 엑셀 파일 형식을 확인해 주세요.');
          setLoading(false);
          return;
        }

        // 화면 목록(stockData)이 비어 있거나 오래됐을 수 있으므로, 서버의 현재 데이터와 직접 맞춰 봅니다.
        // (목록이 비어 있을 때 올리면 모든 와인이 새로 추가돼 중복이 생기던 문제 방지)
        const { data: freshDb, error: freshErr } = await supabase.from('wines').select('*');
        // 지금 보고 있는 층의 와인끼리만 맞춰요 (다른 층 와인은 지우거나 바꾸지 않아요)
        const allRows = (!freshErr && Array.isArray(freshDb) ? freshDb.map(r => mapFromDb(r)) : stockData);
        const baseRows = allRows.filter(w => floorOf(w.rack) === floor);
        // 짝 찾기는 같은 건물 안에서 (삼도빌딩 탭에서 재고없음 와인을 다시 찾았을 때 옮겨지게). 지우기 후보는 지금 탭만.
        const matchPool = allRows.filter(w => sameSite(floorOf(w.rack), floor));

        const matchedWebIds = new Set();
        const excelWithMatch = [];

        // 같은 항목이 서버에 여러 개(중복)일 때는 사진·메모가 있거나 엑셀 수량과 같은 쪽을 남깁니다.
        const pickBest = (cands, excelItem) => cands.sort((a, b) => {
          const score = (w) => (w.customImage ? 4 : 0) + (w.note ? 2 : 0) + (w.currentQty === excelItem.currentQty ? 1 : 0);
          return score(b) - score(a) || a.id - b.id;
        })[0];

        excelRows.forEach((excelItem) => {
          const exactMatch = pickBest(matchPool.filter(
            w => !matchedWebIds.has(w.id) &&
                 w.name === excelItem.name &&
                 w.vintage === excelItem.vintage &&
                 w.rack === excelItem.rack
          ), excelItem);
          if (exactMatch) {
            matchedWebIds.add(exactMatch.id);
            excelWithMatch.push({ excelItem, match: exactMatch });
          } else {
            excelWithMatch.push({ excelItem, match: null });
          }
        });

        excelWithMatch.forEach((item) => {
          if (!item.match) {
            const looseMatch = pickBest(matchPool.filter(
              w => !matchedWebIds.has(w.id) &&
                   w.name === item.excelItem.name &&
                   w.vintage === item.excelItem.vintage
            ), item.excelItem);
            if (looseMatch) {
              matchedWebIds.add(looseMatch.id);
              item.match = looseMatch;
            }
          }
        });

        const diffs = [];
        excelWithMatch.forEach(({ excelItem, match }) => {
          if (match) {
            const qtyChanged = match.currentQty !== excelItem.currentQty;
            const rackChanged = match.rack !== excelItem.rack;
            if (qtyChanged || rackChanged) {
              diffs.push({
                id: match.id,
                name: excelItem.name,
                vintage: excelItem.vintage,
                webQty: match.currentQty,
                excelQty: excelItem.currentQty,
                webRack: match.rack,
                excelRack: excelItem.rack,
                qtyChanged,
                rackChanged,
              });
            }
          }
        });

        // 엑셀과 짝이 맞지 않은 서버 항목: 엑셀에 같은 와인·빈티지가 있으면 '중복', 없으면 '엑셀에 없음'
        const excelKeys = new Set(excelRows.map(x => `${x.name}__${x.vintage}`));
        const unmatched = baseRows.filter(w => !matchedWebIds.has(w.id));
        const dupRows = unmatched.filter(w => excelKeys.has(`${w.name}__${w.vintage}`));
        const missingRows = unmatched.filter(w => !excelKeys.has(`${w.name}__${w.vintage}`));
        const newCount = excelWithMatch.filter(x => !x.match).length;

        if (diffs.length > 0 || unmatched.length > 0) {
          setDiffModalData({
            excelWithMatch, diffs, dupRows, missingRows, newCount,
            excelCount: excelRows.length,
            excelBottles: excelRows.reduce((sum, x) => sum + (x.currentQty || 0), 0),
            serverCount: baseRows.length,
            serverBottles: baseRows.reduce((sum, x) => sum + (x.currentQty || 0), 0),
          });
          setLoading(false);
        } else {
          executeSmartMerge(excelWithMatch, `총 ${excelRows.length}개 와인이 안전하게 업로드 반영되었습니다!`);
        }
      } catch (err) {
        console.error('엑셀 분석 실패:', err);
        alert('엑셀 파일을 읽는 중 오류가 발생했습니다: ' + (err.message || ''));
        setLoading(false);
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  // [핵심 해결] ID 오버플로우 방지 순차 정수 ID + 배치 Upsert
  // deleteIds: 엑셀 기준으로 맞출 때 지울 서버 항목, keepRows: 지우지 않고 남겨 둘 항목
  const executeSmartMerge = async (excelWithMatchList, successMessage = "엑셀 데이터가 안전하게 병합 반영되었습니다.", { deleteIds = [], keepRows = [] } = {}) => {
    setLoading(true);
    try {
      const { data: currentDbWines } = await supabase.from('wines').select('id, name, vintage, rack, custom_image, note, english_name');
      
      const photoStore = new Map();
      const noteStore = new Map();
      const englishStore = new Map();

      (currentDbWines || []).concat(stockData).forEach(w => {
        if (w.custom_image || w.customImage) {
          const img = w.custom_image || w.customImage;
          photoStore.set(`${w.name}__${w.vintage}__${w.rack}`, img);
          photoStore.set(`${w.name}__${w.vintage}`, img);
          photoStore.set(w.name, img);
        }
        if (w.note) noteStore.set(`${w.name}__${w.vintage}__${w.rack}`, w.note);
        if (w.english_name || w.englishName) englishStore.set(w.name, w.english_name || w.englishName);
      });

      // 10만 이하의 안전한 기존 최대 정수 ID 탐색
      let maxId = 0;
      stockData.forEach(w => {
        if (typeof w.id === 'number' && w.id < 1000000 && w.id > maxId) maxId = w.id;
      });
      (currentDbWines || []).forEach(w => {
        const num = Number(w.id);
        if (!isNaN(num) && num < 1000000 && num > maxId) maxId = num;
      });

      const usedIds = new Set();
      const safeMergedList = excelWithMatchList.map(({ excelItem, match }) => {
        let rowId;
        // 기존 항목은 원래 번호를 그대로 써요 (한 번에 등록·사진 등록으로 생긴 큰 번호도 포함).
        // 예전에는 100만 이상 번호를 새 번호로 바꿔서, 엑셀을 올리면 같은 와인이 두 줄로 생겼어요.
        if (match && match.id && Number.isSafeInteger(Number(match.id)) && !usedIds.has(Number(match.id))) {
          rowId = Number(match.id);
        } else {
          maxId += 1;
          rowId = maxId;
        }
        usedIds.add(rowId);

        const preservedPhoto = excelItem.customImage ||
                               (match && match.customImage) ||
                               photoStore.get(`${excelItem.name}__${excelItem.vintage}__${excelItem.rack}`) ||
                               photoStore.get(`${excelItem.name}__${excelItem.vintage}`) ||
                               photoStore.get(excelItem.name) ||
                               null;

        const preservedEnglish = excelItem.englishName ||
                                (match && match.englishName) ||
                                englishStore.get(excelItem.name) ||
                                getWineEnglishName(excelItem.name);

        const preservedNote = excelItem.note !== '' ? excelItem.note :
                              (match && match.note ? match.note :
                              noteStore.get(`${excelItem.name}__${excelItem.vintage}__${excelItem.rack}`) || '');

        return {
          id: rowId,
          country: excelItem.country,
          name: excelItem.name,
          english_name: preservedEnglish,
          vintage: excelItem.vintage,
          rack: excelItem.rack,
          in_qty: match ? match.inQty : (excelItem.inQty || excelItem.currentQty),
          out_qty: match ? match.outQty : (excelItem.outQty || 0),
          current_qty: excelItem.currentQty,
          status: excelItem.currentQty <= 0 ? '재고없음' : '정상',
          note: preservedNote,
          custom_image: preservedPhoto,
        };
      });

      // 100개씩 안전 배치 upsert
      const BATCH_SIZE = 100;
      for (let i = 0; i < safeMergedList.length; i += BATCH_SIZE) {
        const batch = safeMergedList.slice(i, i + BATCH_SIZE);
        const { error: batchErr } = await supabase.from('wines').upsert(batch, { onConflict: 'id' });
        if (batchErr) throw batchErr;
      }

      // 엑셀 기준으로 맞추기: 중복 등 선택한 항목 삭제 (100개씩)
      for (let i = 0; i < deleteIds.length; i += BATCH_SIZE) {
        const batch = deleteIds.slice(i, i + BATCH_SIZE);
        const { error: delErr } = await supabase.from('wines').delete().in('id', batch);
        if (delErr) throw delErr;
      }

      const mergedFloor = floor;
      const mergedIds = new Set(safeMergedList.map(r => String(r.id)));
      setStockData(prev => [
        ...safeMergedList.map(r => mapFromDb(r)),
        ...keepRows,
        ...prev.filter(r => floorOf(r.rack) !== mergedFloor && !mergedIds.has(String(r.id))),
      ]);
      setDiffModalData(null);
      alert(successMessage);
    } catch (err) {
      console.error('스마트 병합 실패:', err);
      alert('병합 처리 중 오류가 발생했습니다: ' + (err.message || ''));
    } finally {
      setLoading(false);
    }
  };

  // 보기 좋은 엑셀(색·테두리·합계·랙별 요약). 서식 라이브러리를 못 불러오면 예전 기본 엑셀로 받아요.
  const handleDownloadExcel = async () => {
    if (floorStock.length === 0) { alert(`${floorLabel(floor)}에 등록된 와인이 없어요.`); return; }
    try {
      await downloadStyledExcel({ stock: floorStock, logs: floorLogs, who: member?.display_name || '', place: floorLabel(floor) });
      return;
    } catch (err) {
      console.error('서식 엑셀 생성 실패, 기본 엑셀로 내려받기:', err);
    }
    handlePlainExcel();
  };

  const handlePlainExcel = () => {
    const stockSheetData = [
      [`${floorLabel(floor)} 재고현황`],
      ['원산지', '와인명(한글)', '빈티지', '보관위치', '총 입고량', '총 출고량', '현재고', '상태', '비고', '이미지링크', '영문명']
    ];
    floorStock.forEach(item => {
      stockSheetData.push([
        item.country, item.name, item.vintage, item.rack,
        item.inQty, item.outQty, item.currentQty, item.status, item.note,
        item.customImage && item.customImage.startsWith('http') ? item.customImage : '',
        item.englishName
      ]);
    });

    const ledgerSheetData = [
      ['변경 이력 (현재 불러온 기록)'],
      ['날짜/일시', '수정자', '구분', '원산지', '와인명', '빈티지', '보관위치', '수량', '변경 전 재고', '변경 후 재고', '사유']
    ];
    floorLogs.forEach(l => {
      ledgerSheetData.push([l.time, l.actorName, l.changeType, l.country, l.name, l.vintage, l.rack, Math.abs(l.delta), l.prevQty, l.newQty, l.reason]);
    });

    const newWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(newWb, XLSX.utils.aoa_to_sheet(stockSheetData), '와인재고현황');
    XLSX.utils.book_append_sheet(newWb, XLSX.utils.aoa_to_sheet(ledgerSheetData), '입출고변경이력');
    XLSX.writeFile(newWb, `서울석유_${floorLabel(floor).replace(/\s+/g, '')}_${new Date().toISOString().slice(0,10)}.xlsx`);
  };

  // 지금 보고 있는 층의 재고와 이력만 (목록 · 숫자 · 점검 · 엑셀 모두 이 기준)
  const floorStock = useMemo(() => stockData.filter(item => floorOf(item.rack) === floor), [stockData, floor]);
  const floorLogs = useMemo(() => historyLogs.filter(l => floorOf(l.rack) === floor), [historyLogs, floor]);
  const floorCounts = useMemo(() => {
    const c = Object.fromEntries(FLOOR_IDS.map(id => [id, 0]));
    stockData.forEach(item => { c[floorOf(item.rack)] += item.currentQty || 0; });
    return c;
  }, [stockData]);

  const rackCountMap = useMemo(() => {
    const map = {};
    floorStock.forEach(item => { map[item.rack] = (map[item.rack] || 0) + item.currentQty; });
    return map;
  }, [floorStock]);

  const specialRacks = useMemo(() => {
    const unique = Array.from(new Set(floorStock.map(item => item.rack))).filter(Boolean);
    return unique
      .filter(r => !WALL_RACKS.includes(r) && !CENTER_RACKS.includes(r))
      .sort((a, b) => (rackCountMap[b] || 0) - (rackCountMap[a] || 0));
  }, [floorStock, rackCountMap]);

  const countryList = useMemo(() => {
    const unique = Array.from(new Set(floorStock.map(item => item.country))).filter(Boolean);
    return ['전체', ...unique];
  }, [floorStock]);

  const vintageOptions = useMemo(() => {
    const nums = floorStock.map(item => vintageNumber(item.vintage)).filter(v => v !== null);
    return Array.from(new Set(nums)).sort((a, b) => a - b);
  }, [floorStock]);

  // 점검 필요: 중복 등록 · 음수 재고. 팀원이 '확인 완료'한 항목은 숫자와 경고에서 빠져요.
  const issues = useMemo(() => findIssues(floorStock), [floorStock]);
  const openIssues = useMemo(() => issues.filter(i => !acks.has(i.signature)), [issues, acks]);
  const { dupSets, dupExtraBottles, checkIds } = useMemo(() => {
    const dups = openIssues.filter(i => i.kind === 'duplicate');
    const all = new Set();
    openIssues.forEach(i => i.rows.forEach(r => all.add(r.id)));
    return { dupSets: dups.length, dupExtraBottles: dups.reduce((s2, i) => s2 + i.extraBottles, 0), checkIds: all };
  }, [openIssues]);

  const loadAcks = async () => {
    const { data, error } = await supabase.from('wine_check_acks').select('*');
    if (error) { setAcksAvailable(false); return; }
    setAcksAvailable(true);
    setAcks(new Map((data || []).map(a => [a.signature, a])));
  };
  useEffect(() => { loadAcks(); }, []);

  const handleAck = async (issue) => {
    const { data, error } = await supabase.from('wine_check_acks')
      .insert([{ signature: issue.signature, kind: issue.kind, label: issue.label }])
      .select().single();
    if (error) {
      if (String(error.code) === '23505') { await loadAcks(); return; } // 다른 팀원이 먼저 확인함
      throw new Error('확인 완료를 저장하지 못했어요. 다시 시도해 주세요.');
    }
    setAcks(prev => new Map(prev).set(data.signature, data));
    showToast('확인 완료로 표시했어요');
  };
  const handleUnack = async (signature) => {
    const { error } = await supabase.from('wine_check_acks').delete().eq('signature', signature);
    if (error) throw new Error('되돌리지 못했어요. 다시 시도해 주세요.');
    setAcks(prev => { const next = new Map(prev); next.delete(signature); return next; });
  };
  const handleDeleteRow = async (row) => {
    if (!isAdmin) throw new Error('항목 삭제는 관리자만 할 수 있어요.');
    const { error } = await supabase.from('wines').delete().eq('id', row.id);
    if (error) throw new Error('지우지 못했어요. 새로고침 후 다시 시도해 주세요.');
    setStockData(prev => prev.filter(w => w.id !== row.id));
    showToast(`${row.name} ${row.vintage} 0병 중복 항목을 지웠어요`);
  };

  // 검색용 키를 와인마다 한 번만 만들어 둬요 (비슷한 표기 검색: 샤또/샤토, Château/Chateau …)
  // 메모에 박스 정보가 글자로만 있는 줄 (관리자에게 '박스 정보 옮기기' 안내)
  const legacyBoxRows = useMemo(() => stockData.filter(w => !hasBoxes(w) && legacyBoxes(w).length > 0), [stockData]);
  const [showBoxMigrate, setShowBoxMigrate] = useState(false);

  const searchIndex = useMemo(() => {
    const m = new Map();
    stockData.forEach(item => {
      const fields = [item.name, item.englishName, String(item.vintage ?? ''), item.note, item.rack];
      m.set(item.id, { fields, keys: fields.map(searchKey), boxes: boxTokens(item) });
    });
    return m;
  }, [stockData]);

  // 사진이 있는 와인 묶음(영문명 기준). 빈티지 중 하나라도 사진이 있으면 '있음'
  const photoGroupKeys = useMemo(() => {
    const set = new Set();
    floorStock.forEach(item => { if (item.customImage) set.add(groupKeyOf(item)); });
    return set;
  }, [floorStock]);

  const filteredData = useMemo(() => {
    const query = prepareQuery(searchTerm);
    // 박스 번호 검색: 비고의 박스 번호와 정확히 같은 것만 (31을 찾을 때 314가 나오지 않게)
    const bq = boxQuery(searchTerm);
    const from = vintageFrom === '' ? null : Number(vintageFrom);
    const to = vintageTo === '' ? null : Number(vintageTo);
    return floorStock.filter(item => {
      const idx = searchIndex.get(item.id);
      const matchSearch = !query || (bq
        ? ((idx?.boxes || []).includes(bq.token) ||
           (!bq.strict && [item.name, item.englishName].some(f => String(f || '').toLowerCase().includes(bq.raw))))
        : (idx ? matchesQuery(query, idx.fields, idx.keys) : true));
      const matchRack = rackMatches(item.rack, selectedRack);
      const matchCountry = selectedCountry === '전체' || item.country === selectedCountry;
      let matchVintage = true;
      if (from !== null || to !== null) {
        const v = vintageNumber(item.vintage);
        matchVintage = v !== null && (from === null || v >= from) && (to === null || v <= to);
      }
      const matchStatus =
        statusFilter === '전체' ? true :
        statusFilter === '재고있음' ? item.currentQty > 0 :
        statusFilter === '품절' ? item.currentQty === 0 :
        checkIds.has(item.id);
      const hasPhoto = photoGroupKeys.has(groupKeyOf(item));
      const matchPhoto = photoFilter === '전체' || (photoFilter === '있음' ? hasPhoto : !hasPhoto);
      return matchSearch && matchRack && matchCountry && matchVintage && matchStatus && matchPhoto;
    });
  }, [floorStock, searchIndex, searchTerm, selectedRack, selectedCountry, vintageFrom, vintageTo, statusFilter, checkIds, photoFilter, photoGroupKeys]);

  // 검색 중일 때 걸린 와인 (삼도빌딩 랙 맵 · 3D 맵에서 위치를 보여 줘요)
  const searchMatchIds = useMemo(
    () => (searchTerm.trim() ? new Set(filteredData.map(r => r.id)) : null),
    [searchTerm, filteredData],
  );
  const allGroups = useMemo(() => buildGroups(floorStock), [floorStock]);
  const groups = useMemo(() => sortGroups(buildGroups(filteredData), sortBy), [filteredData, sortBy]);
  const photoCounts = useMemo(() => {
    const withPhoto = allGroups.filter(g => g.image).length;
    return { 있음: withPhoto, 없음: allGroups.length - withPhoto };
  }, [allGroups]);
  // 랙별 '사진 없는 와인' 수 (2층 랙 맵의 사진 보기)
  const rackNoPhotoMap = useMemo(() => {
    const map = {};
    floorStock.forEach(item => {
      if (photoGroupKeys.has(groupKeyOf(item))) return;
      (map[item.rack] = map[item.rack] || new Set()).add(groupKeyOf(item));
    });
    return Object.fromEntries(Object.entries(map).map(([r, s]) => [r, s.size]));
  }, [floorStock, photoGroupKeys]);
  const filteredBottles = useMemo(() => filteredData.reduce((s, r) => s + (r.currentQty || 0), 0), [filteredData]);
  const errorRows = useMemo(() => openIssues.filter(i => i.kind === 'negative').map(i => i.rows[0]), [openIssues]);

  const stats = useMemo(() => ({
    totalBottles: floorStock.reduce((acc, cur) => acc + cur.currentQty, 0),
    wineCount: allGroups.length,
    rowCount: floorStock.length,
    outOfStockCount: floorStock.filter(i => i.currentQty === 0).length,
    errorCount: errorRows.length,
    checkCount: openIssues.length,
  }), [floorStock, allGroups, errorRows, openIssues]);

  const switchFloor = (id) => {
    if (id === floor) return;
    setFloor(id);
    try { localStorage.setItem('wine.floor', id); } catch { /* 저장 못 해도 화면은 그대로 */ }
    setSelection(null);
    setSelectedRack('전체');
    setSelectedCountry('전체');
    setVintageFrom('');
    setVintageTo('');
    setStatusFilter('전체');
    setPhotoFilter('전체');
    window.scrollTo({ top: 0 });
  };

  const pickerGroups = useMemo(() => {
    const query = prepareQuery(pickerTerm);
    const list = query
      ? allGroups.filter(g => matchesQuery(query, [g.name, g.englishName, ...g.rows.map(r => r.name)]))
      : allGroups;
    return sortGroups(list, 'name').slice(0, 60);
  }, [allGroups, pickerTerm]);

  const selectedGroup = selection ? allGroups.find(g => g.key === selection.key) || null : null;

  // 영문명을 바꾸면 그룹 키가 바뀌므로 선택을 따라가게 함
  useEffect(() => {
    if (!selection || selectedGroup) return;
    const row = stockData.find(r => r.id === selection.rowId);
    // 다른 층으로 옮긴 와인이면 선택을 닫아요 (지금 층 목록에 없으니까요)
    if (row && floorOf(row.rack) === floor) setSelection({ key: groupKeyOf(row), rowId: row.id });
    else setSelection(null);
  }, [selection, selectedGroup, stockData, floor]);

  // PC: "/" 키로 검색창 이동
  const searchRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.target.closest('input, textarea, select')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 박스 QR로 열었을 때 (?box=180&f=SD): 그 장소 탭으로 가서 그 박스 와인만 보여요
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const box = p.get('box');
    if (!box) return;
    const f = p.get('f');
    if (f && FLOOR_IDS.includes(f)) {
      setFloor(f);
      try { localStorage.setItem('wine.floor', f); } catch { /* 저장 못 해도 화면은 그대로 */ }
    }
    setSearchTerm(`박스 ${box}`);
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }, []);

  // 박스 번호로 찾을 때: 그 박스에 몇 병씩 있는지 한눈에
  const boxFocus = useMemo(() => {
    const bq = boxQuery(searchTerm);
    if (!bq || !bq.strict) return null;
    const lines = [];
    filteredData.forEach((row) => {
      boxesWithQty(row).forEach((e) => {
        if (normBox(e.box) === bq.token) lines.push({ row, place: e.place, qty: e.qty });
      });
    });
    if (!lines.length) return null;
    return { box: bq.raw, lines, bottles: lines.reduce((s, l) => s + (l.qty || 0), 0) };
  }, [searchTerm, filteredData]);

  const openWine = (group, rowId) => setSelection({ key: group.key, rowId });
  const openRow = (row) => setSelection({ key: groupKeyOf(row), rowId: row.id });
  const closeWine = () => setSelection(null);
  const scrollToId = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const anyFilter = searchTerm.trim() !== '' || selectedRack !== '전체' || selectedCountry !== '전체' || vintageFrom !== '' || vintageTo !== '' || statusFilter !== '전체' || photoFilter !== '전체';
  const clearFilters = () => {
    setSearchTerm('');
    setSelectedRack('전체');
    setSelectedCountry('전체');
    setVintageFrom('');
    setVintageTo('');
    setStatusFilter('전체');
    setPhotoFilter('전체');
  };
  const toggleStatus = (value) => {
    setStatusFilter(prev => (prev === value ? '전체' : value));
    scrollToId('wine-list');
  };

  const openEditRack = (row) => { if (!needEdit()) return; setEditingRackWine(row); setNewSelectedRack(row.rack); };
  const openEditVintage = (row) => { if (!needEdit()) return; setEditingVintageWine(row); setInputVintage(row.vintage || ''); };
  const openEditNote = (row) => { if (!needEdit()) return; setEditingNoteWine(row); setInputNote(row.note || ''); };
  const openEditEnglish = (row) => {
    if (!needEdit()) return;
    const group = allGroups.find(g => g.key === groupKeyOf(row));
    setEditingEnglishWine({ ...row, groupIds: group ? group.rows.map(r => r.id) : [row.id] });
    setInputEnglishName(row.englishName || '');
    setInputKoreanName(row.name || '');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 gap-3">
        <Wine className="w-10 h-10 text-wine animate-pulse" />
        <p className="text-sm font-medium">와인 재고를 불러오는 중…</p>
      </div>
    );
  }

  // 옮기기에서 고를 보관위치: 지금 장소(같은 건물) 먼저, 그다음 모든 위치
  const moveRacks = (() => {
    const used = [...new Set(stockData.map(w => w.rack).filter(Boolean))];
    const all = [...new Set([...racksFor(floor).filter(r => r !== '직접입력'), ...SAMDO_RACKS, SAMDO_OUT_RACK, FLOOR4_RACK, FLOOR5_RACK, FLOOR7_RACK, FLOOR7_MEETING_RACK, ...used])];
    return [...all.filter(r => sameSite(floorOf(r), floor)), ...all.filter(r => !sameSite(floorOf(r), floor))];
  })();

  const panel = selectedGroup ? (
    <RecordPanel
      key={selectedGroup.key}
      group={selectedGroup}
      selectedRowId={selection.rowId}
      onSelectRow={(rowId) => setSelection(s => ({ ...s, rowId }))}
      historyLogs={historyLogs}
      onRecord={handleRecord}
      onClose={closeWine}
      onEditRack={openEditRack}
      onEditVintage={openEditVintage}
      onEditNote={openEditNote}
      onEditEnglish={openEditEnglish}
      onEditImage={(row) => { if (needEdit()) setEditingImageWine(row); }}
      onZoom={(row) => setZoomedWine(row)}
      onMove={handleMove}
      onSaveBoxes={canEdit ? handleSaveBoxes : null}
      moveRacks={moveRacks}
      readOnly={!canEdit}
    />
  ) : null;

  const navItem = 'w-full h-10 touch:h-12 rounded-xl flex items-center gap-2.5 px-3 text-[length:calc(13.5px*var(--fs,1))] text-slate-300 hover:bg-slate-850 hover:text-slate-100 transition';
  const badge = 'ml-auto shrink-0 text-[length:calc(11px*var(--fs,1))] rounded-full px-2 leading-[calc(18px*var(--fs,1))] tabular';

  const kpis = [
    {
      label: '총 보관',
      value: stats.totalBottles.toLocaleString(),
      unit: '병',
      sub: dupSets > 0 ? `중복 제외 시 약 ${(stats.totalBottles - dupExtraBottles).toLocaleString()}병` : `${stats.rowCount}개 항목`,
    },
    { label: '와인', value: stats.wineCount, unit: '종', sub: '빈티지 묶음 기준' },
    { label: '품절', value: stats.outOfStockCount, unit: '건', tone: 'warn', filter: '품절' },
    { label: '점검 필요', value: stats.checkCount, unit: '건', tone: stats.checkCount > 0 ? 'error' : 'none', filter: '오류', open: () => setShowCheckPanel(true) },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans lg:grid lg:grid-cols-[calc(240px*var(--fs,1))_minmax(0,1fr)] xl:grid-cols-[calc(240px*var(--fs,1))_minmax(0,1fr)_400px]">
      {loadError && <div role="alert" className="fixed z-50 top-12 left-4 right-4 bg-red-950 text-red-200 p-4 rounded-xl">{loadError}</div>}
      <input ref={fileInputRef} type="file" accept=".xlsx, .xls" onChange={handleFileUpload} className="hidden" />

      {/* ───────── PC 사이드바 ───────── */}
      <aside className="hidden lg:flex flex-col sticky top-0 h-screen border-r border-slate-750 bg-[#120f13] px-3 py-5">
        <div className="flex items-center gap-2.5 px-2 pb-6">
          <div className="w-9 h-9 rounded-xl bg-wine/15 border border-wine/35 grid place-items-center text-wine-light">
            <Wine className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <FitText grow={false} min={0.75} className="text-[length:calc(15px*var(--fs,1))] font-bold leading-tight">{floorLabel(floor)}</FitText>
            <div className="text-[length:calc(11.5px*var(--fs,1))] text-slate-400">서울석유</div>
          </div>
        </div>

        <div className="text-[length:calc(11px*var(--fs,1))] text-slate-500 px-3 pb-1.5">보관 장소</div>
        <nav className="flex flex-col gap-0.5 mb-4" aria-label="보관 장소">
          {FLOORS.map(f => (
            <button
              key={f.id}
              type="button"
              aria-current={floor === f.id ? 'page' : undefined}
              onClick={() => switchFloor(f.id)}
              className={`${navItem} ${floor === f.id ? 'bg-wine/20 text-white font-semibold ring-1 ring-wine/50' : ''}`}
            >
              <Wine className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>{f.label}</FitText>
              <span className={`${badge} ${floor === f.id ? 'bg-wine/40 text-rose-100' : 'bg-slate-800 text-slate-400'}`}>{floorCounts[f.id].toLocaleString()}</span>
            </button>
          ))}
        </nav>

        <nav className="flex flex-col gap-0.5" aria-label="메뉴">
          <button type="button" className={`${navItem} bg-slate-850 text-slate-100 font-semibold`} onClick={() => { setStatusFilter('전체'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
            <ListIcon className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>재고 목록</FitText>
            <span className={`${badge} bg-slate-800 text-slate-400`}>{stats.wineCount}</span>
          </button>
          {(floor === '2F' || floor === 'SD') && (
            <button type="button" className={navItem} onClick={() => scrollToId('rack-map')}>
              <Grid3X3 className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>랙 맵</FitText>
            </button>
          )}
          <button type="button" className={navItem} onClick={() => setShowLogModal(true)}>
            <History className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>입출고 이력</FitText>
            {floorLogs.length > 0 && <span className={`${badge} bg-amber-500 text-gold-dark font-bold`}>{floorLogs.length}</span>}
          </button>
          <button type="button" className={navItem} onClick={() => setShowCheckPanel(true)}>
            <AlertTriangle className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>점검 필요</FitText>
            {stats.checkCount > 0 && <span className={`${badge} bg-red-400 text-red-950 font-bold`}>{stats.checkCount}</span>}
          </button>
        </nav>

        <div className="text-[length:calc(11px*var(--fs,1))] text-slate-500 px-3 pt-6 pb-1.5">데이터 관리</div>
        <nav className="flex flex-col gap-0.5" aria-label="데이터 관리">
          {canEdit && <button type="button" className={navItem} onClick={() => setShowAddModal(true)}>
            <Plus className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>와인 추가</FitText>
          </button>}
          {canEdit && <button type="button" className={navItem} onClick={() => setShowTemplateImport(true)}>
            <FileSpreadsheet className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>엑셀 양식으로 등록</FitText>
          </button>}
          <button type="button" className={navItem} onClick={handleDownloadExcel}>
            <Download className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>엑셀 다운로드</FitText>
          </button>
          <button type="button" className={navItem} onClick={() => isAdmin ? fileInputRef.current?.click() : alert('엑셀 일괄 변경은 관리자만 할 수 있어요.')}>
            <Upload className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>새 엑셀 올리기</FitText>
          </button>
          {canEdit && <button type="button" className={navItem} onClick={openEnglishBulk}>
            <Edit3 className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>영문명 한꺼번에 고치기</FitText>
          </button>}
          {canEdit && <button type="button" className={navItem} onClick={() => setShowPhotoBulk(true)}>
            <Camera className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>사진 한꺼번에 붙이기</FitText>
          </button>}
          {canEdit && <button type="button" className={navItem} onClick={() => setStockTake({ filter: '' })}>
            <ClipboardCheck className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>재고 실사</FitText>
          </button>}
          <button type="button" className={navItem} onClick={() => setShowBoxLabels(true)}>
            <QrCode className="w-[17px] h-[17px] shrink-0" /> <FitText min={0.75}>박스 QR 라벨</FitText>
          </button>
        </nav>
        {isAdmin && <button
          type="button"
          onClick={() => setShowBackups(true)}
          className="mt-2 h-10 touch:h-12 rounded-xl border border-dashed border-slate-600 flex items-center gap-2.5 px-3 text-[length:calc(13px*var(--fs,1))] text-slate-300 hover:border-gold/60 hover:text-white transition"
        >
          <DatabaseBackup className="w-4 h-4 shrink-0" /> <FitText min={0.75}>백업 · 복원</FitText>
        </button>}

        <div className="mt-auto pt-3 border-t border-slate-750 flex items-center gap-2 text-[length:calc(11.5px*var(--fs,1))] text-slate-400 px-2">
          <span className="w-[7px] h-[7px] rounded-full bg-emerald-400" /> 실시간 동기화 중
        </div>
      </aside>

      {/* ───────── 가운데 본문 ───────── */}
      <div className="min-w-0">
        {/* 모바일 헤더 */}
        <header className="lg:hidden sticky top-0 z-30 bg-slate-950/95 backdrop-blur border-b border-slate-850 px-4 pb-2.5 pt-[max(10px,env(safe-area-inset-top))] flex flex-wrap items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-wine/15 border border-wine/35 grid place-items-center text-wine-light shrink-0">
            <Wine className="w-[18px] h-[18px]" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-[length:calc(17px*var(--fs,1))] font-bold leading-tight tracking-tight truncate">{floorLabel(floor)}</h1>
            <p className="text-[length:calc(11.5px*var(--fs,1))] text-slate-400 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> 실시간 동기화 중
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowMoreMenu(true)}
            aria-label="더보기 메뉴"
            className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-750 grid place-items-center text-slate-300"
          >
            <MoreIcon />
          </button>
          <div className="basis-full grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 mt-1 rounded-xl bg-slate-900 border border-slate-750" role="tablist" aria-label="보관 장소">
            {FLOORS.map(f => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={floor === f.id}
                onClick={() => switchFloor(f.id)}
                className={`h-11 min-w-0 px-1 rounded-lg text-[length:calc(12.5px*var(--fs,1))] font-semibold flex flex-col items-center justify-center leading-tight transition ${floor === f.id ? 'bg-wine text-white shadow' : 'text-slate-400'}`}
              >
                <FitText grow={false} min={0.7} className="w-full text-center">{f.short}</FitText>
                <span className={`text-[length:calc(10.5px*var(--fs,1))] font-normal tabular ${floor === f.id ? 'text-rose-100' : 'text-slate-500'}`}>{floorCounts[f.id].toLocaleString()}병</span>
              </button>
            ))}
          </div>
        </header>

        <main className="px-4 lg:px-6 pt-3 lg:pt-5 pb-28 lg:pb-10 space-y-3 lg:space-y-4 max-w-[1120px] mx-auto">
          {/* PC 상단: 검색 + 와인 추가 */}
          <div className="hidden lg:flex gap-2.5">
            <label className="flex-1 h-11 rounded-xl bg-slate-900 border border-slate-750 flex items-center gap-2.5 px-3.5 focus-within:border-wine">
              <Search className="w-4 h-4 text-slate-500" />
              <input
                ref={searchRef}
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="와인명(한글/영문) · 빈티지 · 메모 · 박스 번호 검색"
                className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
              />
              <kbd className="text-[length:calc(11px*var(--fs,1))] text-slate-400 border border-slate-700 rounded px-1.5 leading-[18px] font-sans">/</kbd>
            </label>
            {canEdit && <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="h-11 px-4 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-sm flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> 와인 추가
            </button>}
          </div>

          {/* 데이터가 비었을 때 안내 */}
          {floor !== '2F' && floorStock.length === 0 && (
            <div className="bg-slate-900 border border-wine/40 rounded-2xl p-6 text-center space-y-3">
              <Wine className="w-9 h-9 text-wine-light mx-auto" />
              <h2 className="text-lg font-bold text-white">{floorLabel(floor)}에 등록된 와인이 없어요</h2>
              <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">와인 추가에서 하나씩, 또는 목록을 붙여넣어 한 번에 등록할 수 있어요.</p>
              {canEdit && <button type="button" onClick={() => setShowBulkAdd(true)} className="inline-flex items-center gap-2 px-5 py-2.5 bg-wine hover:bg-rose-600 text-white rounded-xl text-sm font-bold">
                <Plus className="w-4 h-4" /> 여러 와인 한 번에 등록
              </button>}
            </div>
          )}
          {stockData.length === 0 && (
            <div className="bg-slate-900 border border-wine/40 rounded-2xl p-6 text-center space-y-3">
              <AlertCircle className="w-9 h-9 text-wine-light mx-auto" />
              <h2 className="text-lg font-bold text-white">등록된 와인 데이터가 없어요</h2>
              <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                가지고 계신 최신 재고 엑셀 파일을 올리면 전체 품목이 바로 복구돼요.
              </p>
              <button
                type="button"
                onClick={() => isAdmin ? fileInputRef.current?.click() : alert('엑셀 일괄 변경은 관리자만 할 수 있어요.')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-wine hover:bg-rose-600 text-white rounded-xl text-sm font-bold"
              >
                <Upload className="w-4 h-4" /> 엑셀 파일 올리기
              </button>
            </div>
          )}

          {/* 요약 숫자 */}
          <div className="grid grid-cols-4 gap-2 lg:gap-2.5">
            {kpis.map((k) => {
              const clickable = !!k.filter;
              const active = clickable && statusFilter === k.filter;
              const toneCls =
                k.tone === 'error' ? 'border-red-400/45 bg-red-400/10' :
                active ? 'border-gold/70 bg-gold/10' : 'border-slate-750 bg-slate-900';
              const valueCls = k.tone === 'error' ? 'text-red-400' : k.tone === 'warn' ? 'text-amber-400' : 'text-slate-100';
              const Tag = clickable ? 'button' : 'div';
              return (
                <Tag
                  key={k.label}
                  type={clickable ? 'button' : undefined}
                  onClick={clickable ? (k.open || (() => toggleStatus(k.filter))) : undefined}
                  aria-pressed={clickable ? active : undefined}
                  className={`text-left rounded-2xl border px-2.5 py-2 lg:px-4 lg:py-3 ${toneCls} ${clickable ? 'hover:border-slate-500 transition' : ''}`}
                >
                  <div className={`text-[length:calc(19px*var(--fs,1))] lg:text-2xl font-bold tracking-tight tabular leading-tight ${valueCls}`}>
                    {k.value}<span className="text-[length:calc(11px*var(--fs,1))] lg:text-xs font-normal text-slate-400 ml-0.5">{k.unit}</span>
                  </div>
                  <div className="text-[length:calc(11px*var(--fs,1))] lg:text-xs text-slate-400 mt-0.5 truncate">{k.label}</div>
                  {k.sub && <div className="hidden lg:block text-[length:calc(11px*var(--fs,1))] text-slate-500 truncate">{k.sub}</div>}
                </Tag>
              );
            })}
          </div>

          {/* 중복 등록 경고 */}
          {dupSets > 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2.5 text-[length:calc(12.5px*var(--fs,1))] lg:text-[length:calc(13px*var(--fs,1))]">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 text-slate-200 leading-relaxed">
                <b className="text-amber-200">같은 와인·빈티지·위치가 두 번 등록된 항목이 {dupSets}건</b> 있어요.
                총 보관 숫자가 실제보다 약 {dupExtraBottles.toLocaleString()}병 많게 보일 수 있어요.
              </div>
              <button type="button" onClick={() => setShowCheckPanel(true)} className="shrink-0 text-amber-200 font-semibold hover:underline">
                확인 ›
              </button>
            </div>
          )}

          {/* 재고 오류 경고 */}
          {errorRows.length > 0 && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-red-400/30 bg-red-400/10 px-3.5 py-2.5 text-[length:calc(12.5px*var(--fs,1))] lg:text-[length:calc(13px*var(--fs,1))]">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="text-red-200 font-semibold">{errorRows[0].name}</span>
                <span className="text-slate-300"> ({errorRows[0].vintage} · {rackLabel(errorRows[0].rack)}) 현재고 </span>
                <b className="text-red-300 tabular">{errorRows[0].currentQty}병</b>
                {errorRows.length > 1 && <span className="text-slate-400"> 외 {errorRows.length - 1}건</span>}
              </div>
              <button
                type="button"
                onClick={() => setShowCheckPanel(true)}
                className="shrink-0 text-red-200 font-semibold hover:underline"
              >
                확인 ›
              </button>
            </div>
          )}

          {floor === '2F' && (
            <RackMap
              rackCountMap={rackCountMap}
              rackNoPhotoMap={rackNoPhotoMap}
              photoCounts={photoCounts}
              specialRacks={specialRacks}
              selectedRack={selectedRack}
              onSelect={(r) => setSelectedRack(r)}
              stock={floorStock}
              matchIds={searchMatchIds}
              onOpenRow={openRow}
            />
          )}

          {floor === '7F' && (
            <Cellar7Map stock={floorStock} matchIds={searchMatchIds} onOpenRow={openRow} />
          )}

          {/* 삼도빌딩 랙 맵: 구역·층·박스와 사진 유무 */}
          {/* 삼도빌딩 재고없음: 정리표에 없거나 위치가 비어 있던 와인 */}
          {!canEdit && (
            <div className="mb-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-[length:calc(13px*var(--fs,1))] text-slate-300">
              <b className="text-slate-100">보기 전용 계정이에요.</b> 재고 · 이력 · 지도는 볼 수 있고, 입출고나 수정은 관리자에게 권한을 받은 뒤 할 수 있어요.
            </div>
          )}
          {isAdmin && legacyBoxRows.length > 0 && (
            <div className="rounded-2xl border border-sky-400/30 bg-sky-400/10 px-3.5 py-2.5 text-[length:calc(12.5px*var(--fs,1))] text-sky-100 flex flex-wrap items-center gap-2">
              <span>메모에 글자로 적힌 박스 정보 <b className="tabular">{legacyBoxRows.length}줄</b>을 '박스 칸'으로 옮겨야 박스별 입출고 · 옮기기가 정확해져요.</span>
              <button type="button" onClick={() => setShowBoxMigrate(true)} className="ml-auto px-3 py-1.5 rounded-lg bg-sky-500/80 hover:bg-sky-500 text-white font-semibold">미리 보고 옮기기</button>
            </div>
          )}
          {floor === 'SDX' && (
            <div className="rounded-2xl border border-amber-300/30 bg-amber-300/10 px-3.5 py-2.5 text-[length:calc(12.5px*var(--fs,1))] lg:text-[length:calc(13px*var(--fs,1))] text-amber-100 leading-relaxed">
              삼도빌딩 정리표에 없거나 위치가 비어 있던 와인이에요. 재고가 없을 수 있어 따로 모아 뒀어요.
              <span className="block text-amber-200/80 text-[length:calc(11.5px*var(--fs,1))] mt-0.5">현장에서 찾으면 와인을 열어 보관위치를 삼도빌딩 구역으로 바꾸고, 없으면 그대로 두거나 지워 주세요.</span>
            </div>
          )}

          {floor === 'SD' && floorStock.length > 0 && (
            <SamdoMap
              stock={floorStock}
              selectedRack={selectedRack}
              onSelect={(r) => { setSelectedRack(r); if (r !== '전체') scrollToId('wine-list'); }}
              onOpenRow={openRow}
              onBulkPhotos={() => setShowPhotoBulk(true)}
              matchIds={searchMatchIds}
            />
          )}

          {/* 모바일 검색 */}
          <label className="lg:hidden h-11 rounded-xl bg-slate-900 border border-slate-750 flex items-center gap-2.5 px-3.5 focus-within:border-wine">
            <Search className="w-4 h-4 text-slate-500" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="와인명 · 빈티지 · 박스 번호 검색"
              className="flex-1 bg-transparent text-[length:calc(15px*var(--fs,1))] text-slate-100 placeholder-slate-500 focus:outline-none"
            />
          </label>

          <div id="wine-list" className="scroll-mt-20 space-y-2.5">
            <FilterBar
              countries={countryList}
              vintages={vintageOptions}
              selectedCountry={selectedCountry}
              onCountry={setSelectedCountry}
              vintageFrom={vintageFrom}
              vintageTo={vintageTo}
              onVintageFrom={setVintageFrom}
              onVintageTo={setVintageTo}
              statusFilter={statusFilter}
              onStatus={setStatusFilter}
              photoFilter={photoFilter}
              onPhoto={setPhotoFilter}
              photoCounts={photoCounts}
              sortBy={sortBy}
              onSort={setSortBy}
              selectedRack={selectedRack}
              onRack={setSelectedRack}
              showSort={!isDesktop}
              resultText={
                <span className="flex items-center gap-2">
                  <span>
                    <b className="text-slate-100 font-semibold">{groups.length}종 · {filteredBottles.toLocaleString()}병</b>
                    {anyFilter ? ' 표시 중' : ' 전체'}
                    <span className="text-slate-500"> · 같은 와인은 빈티지별로 묶음</span>
                  </span>
                  {anyFilter && (
                    <button type="button" onClick={clearFilters} className="ml-auto text-slate-300 underline underline-offset-2 hover:text-white">
                      필터 모두 해제
                    </button>
                  )}
                </span>
              }
            />

            {boxFocus && (
              <div className="mb-3 rounded-2xl border border-gold/40 bg-gold/5 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Package className="w-5 h-5 text-gold shrink-0" />
                  <span className="text-[length:calc(15px*var(--fs,1))] font-bold text-white">박스 {boxFocus.box}</span>
                  <span className="text-[length:calc(12.5px*var(--fs,1))] text-slate-400">{boxFocus.lines.length}종 · {boxFocus.bottles}병</span>
                  {canEdit && <button type="button" onClick={() => setStockTake({ filter: `박스 ${boxFocus.box}` })} className="ml-auto h-10 px-3 rounded-xl border border-slate-600 text-[length:calc(13px*var(--fs,1))] text-slate-100 hover:bg-slate-800 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4" /> 이 박스 실사
                  </button>}
                </div>
                <ul className="mt-2 space-y-1 text-[length:calc(13px*var(--fs,1))]">
                  {boxFocus.lines.map((l, i) => (
                    <li key={`${l.row.id}-${i}`} className="flex items-baseline gap-2 min-w-0">
                      <button type="button" onClick={() => openRow(l.row)} className="text-slate-100 truncate hover:underline text-left">{l.row.name} <span className="text-gold tabular">{l.row.vintage}</span></button>
                      {l.place && <span className="text-slate-500 shrink-0">{l.place}</span>}
                      <span className="ml-auto tabular text-slate-100 font-semibold shrink-0">{l.qty == null ? '병 수 모름' : `${l.qty}병`}</span>
                      <span className="tabular text-slate-500 shrink-0">/ 전체 {l.row.currentQty}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {groups.length === 0 ? (
              <div className="rounded-2xl border border-slate-750 bg-slate-900 px-4 py-10 text-center text-sm text-slate-400">
                조건에 맞는 와인이 없어요.
                {anyFilter && (
                  <button type="button" onClick={clearFilters} className="block mx-auto mt-2 text-slate-200 underline underline-offset-2">
                    필터 모두 해제
                  </button>
                )}
              </div>
            ) : isDesktop ? (
              <GroupTable
                groups={groups}
                onOpen={openWine}
                selectedKey={selection?.key}
                selectedRowId={selection?.rowId}
                sortBy={sortBy}
                onSort={setSortBy}
              />
            ) : (
              <GroupCards groups={groups} onOpen={openWine} selectedKey={selection?.key} selectedRowId={selection?.rowId} />
            )}
          </div>
        </main>
      </div>

      {/* ───────── PC 오른쪽: 선택한 와인 패널 ───────── */}
      <aside className="hidden xl:block sticky top-0 h-screen border-l border-slate-750 bg-[#141115]">
        {isWide && (panel || (
          <div className="h-full flex flex-col px-5 py-5">
            <div className="rounded-2xl border border-dashed border-slate-700 px-5 py-8 text-center">
              <InOutIcon className="w-7 h-7 mx-auto text-slate-500" />
              <p className="mt-3 text-sm text-slate-200 font-semibold">와인을 고르면 여기서 입출고를 기록해요</p>
              <p className="mt-1 text-xs text-slate-400">목록에서 와인이나 빈티지 칩을 눌러 보세요.</p>
            </div>
            <div className="mt-6 text-xs text-slate-400 mb-2">최근 입출고</div>
            <ul className="space-y-1 overflow-y-auto">
              {floorLogs.slice(0, 8).map((l) => {
                const row = stockData.find(r => r.id === l.wineId);
                return (
                  <li key={l.logId}>
                    <button
                      type="button"
                      disabled={!row}
                      onClick={() => row && openRow(row)}
                      className="w-full text-left rounded-xl px-2.5 py-2 hover:bg-slate-850 disabled:hover:bg-transparent"
                    >
                      <div className="flex items-center gap-2 text-[length:calc(12.5px*var(--fs,1))]">
                        <span className="text-slate-100 truncate">{l.name}</span>
                        <span className="text-gold tabular shrink-0">{l.vintage}</span>
                        <span className="ml-auto text-[length:calc(11px*var(--fs,1))] text-slate-500 tabular shrink-0">{String(l.time || '').slice(5, 16)}</span>
                      </div>
                      <div className="text-[length:calc(11.5px*var(--fs,1))] text-slate-400 truncate">{l.actorName} · {l.reason}</div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </aside>

      {/* ───────── 모바일·태블릿: 아래에서 올라오는 기록 시트 ───────── */}
      {!isWide && selectedGroup && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="입출고 기록">
          <div className="absolute inset-0 bg-black/60" onClick={closeWine} />
          <div className="absolute inset-x-0 bottom-0 top-[7vh] lg:top-0 lg:left-auto lg:w-[420px] bg-[#171318] rounded-t-3xl lg:rounded-none border-t lg:border-t-0 lg:border-l border-slate-700 flex flex-col pb-safe">
            <div className="lg:hidden w-10 h-1.5 rounded-full bg-slate-700 mx-auto mt-2.5 shrink-0" />
            {panel}
          </div>
        </div>
      )}

      {/* ───────── 모바일 하단 탭 ───────── */}
      <nav className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-[#120f13]/95 backdrop-blur border-t border-slate-750 pb-safe" aria-label="하단 메뉴">
        <div className="grid grid-cols-5 h-[62px] items-center">
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex flex-col items-center gap-1 text-[length:calc(10.5px*var(--fs,1))] text-slate-100">
            <ListIcon className="w-[22px] h-[22px]" /> 재고
          </button>
          <button type="button" onClick={() => (floor === '2F' || floor === 'SD') ? scrollToId('rack-map') : scrollToId('wine-list')} className="flex flex-col items-center gap-1 text-[length:calc(10.5px*var(--fs,1))] text-slate-500">
            <Grid3X3 className="w-[22px] h-[22px]" /> {(floor === '2F' || floor === 'SD') ? '랙 맵' : '목록'}
          </button>
          <button type="button" onClick={() => { if (!needEdit()) return; setPickerTerm(''); setShowPicker(true); }} className="flex flex-col items-center -mt-6" aria-label="입출고 기록하기">
            <span className="w-[54px] h-[54px] rounded-[18px] bg-wine grid place-items-center text-white shadow-lg shadow-wine/40">
              <InOutIcon className="w-6 h-6" />
            </span>
            <span className="text-[length:calc(10.5px*var(--fs,1))] text-rose-200 mt-1">입출고</span>
          </button>
          <button type="button" onClick={() => setShowLogModal(true)} className="flex flex-col items-center gap-1 text-[length:calc(10.5px*var(--fs,1))] text-slate-500">
            <span className="relative">
              <History className="w-[22px] h-[22px]" />
              {floorLogs.length > 0 && (
                <span className="absolute -top-1.5 -right-3 bg-amber-500 text-gold-dark text-[length:calc(9px*var(--fs,1))] font-bold rounded-full px-1 leading-[14px] tabular">{floorLogs.length}</span>
              )}
            </span>
            이력
          </button>
          <button type="button" onClick={() => setShowMoreMenu(true)} className="flex flex-col items-center gap-1 text-[length:calc(10.5px*var(--fs,1))] text-slate-500">
            <MoreIcon className="w-[22px] h-[22px]" /> 더보기
          </button>
        </div>
      </nav>

      {/* ───────── 더보기 메뉴 (모바일) ───────── */}
      {showMoreMenu && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="더보기 메뉴">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowMoreMenu(false)} />
          <div className="absolute inset-x-0 bottom-0 bg-[#171318] rounded-t-3xl border-t border-slate-700 px-4 pt-2.5 pb-safe">
            <div className="w-10 h-1.5 rounded-full bg-slate-700 mx-auto mb-3" />
            <div className="space-y-1 pb-4">
              {[
                { icon: Plus, label: '와인 추가', onClick: () => setShowAddModal(true), edit: true },
                { icon: FileSpreadsheet, label: '엑셀 양식으로 등록', onClick: () => setShowTemplateImport(true), edit: true },
                { icon: PlusCircle, label: '여러 와인 한 번에 등록', onClick: () => setShowBulkAdd(true), edit: true },
                { icon: Download, label: '엑셀 다운로드', onClick: handleDownloadExcel },
                { icon: Upload, label: '새 엑셀 올리기', onClick: () => isAdmin ? fileInputRef.current?.click() : alert('엑셀 일괄 변경은 관리자만 할 수 있어요.') },
                { icon: Edit3, label: '영문명 한꺼번에 고치기', onClick: openEnglishBulk, edit: true },
                { icon: Camera, label: '사진 한꺼번에 붙이기', onClick: () => setShowPhotoBulk(true), edit: true },
                { icon: ClipboardCheck, label: '재고 실사', onClick: () => setStockTake({ filter: '' }), edit: true },
                { icon: QrCode, label: '박스 QR 라벨', onClick: () => setShowBoxLabels(true) },
                { icon: History, label: '입출고 이력', onClick: () => setShowLogModal(true) },
              ].filter((it) => canEdit || !it.edit).map(({ icon: Icon, label, onClick }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => { setShowMoreMenu(false); onClick(); }}
                  className="w-full h-12 rounded-xl flex items-center gap-3 px-3 text-[length:calc(15px*var(--fs,1))] text-slate-100 hover:bg-slate-850"
                >
                  <Icon className="w-5 h-5 text-slate-400" /> {label}
                </button>
              ))}
              {isAdmin && <div className="h-px bg-slate-750 my-2" />}
              {isAdmin && <button
                type="button"
                onClick={() => { setShowMoreMenu(false); setShowBackups(true); }}
                className="w-full rounded-xl flex items-start gap-3 px-3 py-2.5 text-left hover:bg-slate-800"
              >
                <DatabaseBackup className="w-5 h-5 text-gold mt-0.5" />
                <span>
                  <span className="block text-[length:calc(15px*var(--fs,1))] text-slate-100">백업 · 복원</span>
                  <span className="block text-xs text-slate-500">자동 백업 목록 · 엑셀로 받기 · 그때로 되돌리기</span>
                </span>
              </button>}
            </div>
          </div>
        </div>
      )}

      {/* ───────── 입출고할 와인 고르기 (모바일 가운데 버튼) ───────── */}
      {showPicker && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="입출고할 와인 고르기">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowPicker(false)} />
          <div className="absolute inset-x-0 bottom-0 top-[7vh] bg-[#171318] rounded-t-3xl border-t border-slate-700 flex flex-col pb-safe">
            <div className="w-10 h-1.5 rounded-full bg-slate-700 mx-auto mt-2.5 shrink-0" />
            <div className="px-4 pt-3 pb-2 shrink-0">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-base font-bold">어떤 와인을 기록할까요?</h2>
                <button type="button" onClick={() => setShowPicker(false)} aria-label="닫기" className="w-8 h-8 rounded-lg border border-slate-700 grid place-items-center text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <label className="h-11 rounded-xl bg-slate-900 border border-slate-750 flex items-center gap-2.5 px-3.5 focus-within:border-wine">
                <Search className="w-4 h-4 text-slate-500" />
                <input
                  type="search"
                  autoFocus
                  value={pickerTerm}
                  onChange={(e) => setPickerTerm(e.target.value)}
                  placeholder="와인 이름으로 찾기"
                  className="flex-1 bg-transparent text-[length:calc(15px*var(--fs,1))] text-slate-100 placeholder-slate-500 focus:outline-none"
                />
              </label>
            </div>
            <ul className="flex-1 overflow-y-auto px-2 pb-4">
              {pickerGroups.map((g) => (
                <li key={g.key}>
                  <button
                    type="button"
                    onClick={() => { setShowPicker(false); openWine(g, g.rows[0].id); }}
                    className="w-full text-left rounded-xl px-2.5 py-2.5 hover:bg-slate-850 flex items-center gap-3"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[length:calc(14.5px*var(--fs,1))] text-slate-100 truncate">{g.name}</span>
                      <span className="block text-[length:calc(12px*var(--fs,1))] text-slate-400 truncate">
                        {rackLabel(g.primaryRack)} · 빈티지 {g.rows.length}개
                      </span>
                    </span>
                    <span className="text-base font-bold tabular">{g.totalQty}<span className="text-[length:calc(11px*var(--fs,1))] font-normal text-slate-400">병</span></span>
                  </button>
                </li>
              ))}
              {pickerGroups.length === 0 && <li className="px-3 py-8 text-center text-sm text-slate-400">찾는 와인이 없어요.</li>}
            </ul>
          </div>
        </div>
      )}

      {/* ───────── 초기화 확인 ───────── */}
      {showCheckPanel && (
        <CheckPanel
          issues={issues}
          acks={acks}
          acksAvailable={acksAvailable}
          isAdmin={isAdmin}
          onAck={handleAck}
          onUnack={handleUnack}
          onDeleteRow={handleDeleteRow}
          onOpenRow={(row) => { setShowCheckPanel(false); openRow(row); }}
          onShowInList={() => { setShowCheckPanel(false); setStatusFilter('오류'); scrollToId('wine-list'); }}
          onClose={() => setShowCheckPanel(false)}
        />
      )}

      {showBackups && <BackupPanel supabase={supabase} XLSX={XLSX} onClose={() => setShowBackups(false)} />}
      {stockTake && (
        <StockTake
          rows={floorStock}
          floorId={floor}
          floorName={floorLabel(floor)}
          initialFilter={stockTake.filter}
          onApply={handleStockTakeApply}
          onClose={() => setStockTake(null)}
        />
      )}
      {showBoxLabels && <BoxLabels rows={floorStock} floorName={floorLabel(floor)} onClose={() => setShowBoxLabels(false)} />}
      {showBoxMigrate && (
        <BoxMigrate rows={legacyBoxRows} supabase={supabase} onClose={() => setShowBoxMigrate(false)}
          onDone={async (updated, skipped) => {
            setShowBoxMigrate(false);
            await refreshRows(legacyBoxRows.map(r => r.id));
            showToast(`박스 정보 ${updated}줄을 옮겼어요${skipped ? ` (그사이 바뀐 ${skipped}줄은 건너뜀)` : ''}`);
          }} />
      )}

      {/* ───────── 알림 ───────── */}
      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 z-[60] max-w-[90vw] px-4 py-2.5 rounded-xl bg-slate-100 text-slate-950 text-[length:calc(13px*var(--fs,1))] font-medium shadow-xl" role="status">
          {toast}
        </div>
      )}

      {/* 빈티지 수정 모달 */}
      {editingVintageWine && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base flex items-center gap-1.5">
                  <Edit3 className="w-4 h-4 text-amber-400" /> 빈티지 수정
                </h3>
                <p className="text-xs text-rose-400 mt-0.5 truncate max-w-[240px]">
                  {editingVintageWine.name}
                </p>
              </div>
              <button onClick={() => setEditingVintageWine(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">빈티지 (연도 또는 NV)</label>
              <input
                type="text"
                placeholder="예: 2018 또는 NV"
                value={inputVintage}
                onChange={(e) => setInputVintage(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white font-mono focus:outline-none focus:border-rose-500"
                autoFocus
              />
              <p className="text-[length:calc(11px*var(--fs,1))] text-slate-500">
                * 숫자가 없는 샴페인은 NV로 입력해 주세요.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-800 flex gap-2">
              <button
                type="button"
                onClick={() => setEditingVintageWine(null)}
                className="flex-1 py-2 bg-slate-800 text-slate-300 rounded-xl text-xs font-medium"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveVintage}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow-md"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 비고(메모) 수정 모달 */}
      {editingNoteWine && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base flex items-center gap-1.5">
                  <Edit3 className="w-4 h-4 text-amber-400" /> 비고 (메모) 수정
                </h3>
                <p className="text-xs text-rose-400 mt-0.5 truncate max-w-[240px]">
                  {editingNoteWine.name} ({editingNoteWine.vintage})
                </p>
              </div>
              <button onClick={() => setEditingNoteWine(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">비고 내용 입력</label>
              <input
                type="text"
                placeholder="예: 매그넘 1500ml, 선물용, 보관상태 주의 등"
                value={inputNote}
                onChange={(e) => setInputNote(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500"
                autoFocus
              />
              <p className="text-[length:calc(11px*var(--fs,1))] text-slate-500">
                * 공백으로 비워두고 저장하시면 비고 라벨이 삭제됩니다.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-800 flex gap-2">
              <button
                type="button"
                onClick={() => setEditingNoteWine(null)}
                className="flex-1 py-2 bg-slate-800 text-slate-300 rounded-xl text-xs font-medium"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveNote}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow-md"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 엑셀 반영 전 검토 */}
      {diffModalData && (
        <SyncReview
          data={diffModalData}
          onCancel={() => setDiffModalData(null)}
          onApply={async ({ deleteDup, deleteMissing, backup }) => {
            // 적용 직전 서버에 자동 백업 (백업 · 복원에서 되돌릴 수 있어요)
            const { error: backupErr } = await supabase.rpc('create_wine_backup', { p_reason: `엑셀 올리기 전 (${floorLabel(floor)})`, p_kind: 'before_sync' });
            if (backupErr && backupErr.code !== 'PGRST202') {
              console.warn('서버 백업 실패:', backupErr);
              showToast('서버 백업은 못 했지만 계속 진행해요.');
            }
            if (backup) await handleDownloadExcel();
            const del = new Set([
              ...(deleteDup ? diffModalData.dupRows.map(r => r.id) : []),
              ...(deleteMissing ? diffModalData.missingRows.map(r => r.id) : []),
            ]);
            const keepRows = [...diffModalData.dupRows, ...diffModalData.missingRows].filter(r => !del.has(r.id));
            executeSmartMerge(
              diffModalData.excelWithMatch,
              del.size > 0
                ? `엑셀 기준으로 맞췄어요. ${diffModalData.excelWithMatch.length}개 항목 반영, ${del.size}개 항목 삭제.`
                : '엑셀 내용이 반영됐어요.',
              { deleteIds: [...del], keepRows }
            );
          }}
        />
      )}

      {/* 랙 이동 모달 */}
      {editingRackWine && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base flex items-center gap-1.5"><MapPin className="w-4 h-4 text-rose-500" /> 보관 랙 위치 이동</h3>
                <p className="text-xs text-rose-400 mt-0.5 truncate max-w-[240px]">{editingRackWine.name}</p>
              </div>
              <button onClick={() => setEditingRackWine(null)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <span className="text-xs text-slate-400 block mb-1">현재 보관 위치</span>
                <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-sm font-bold text-white font-mono">📍 {editingRackWine.rack}</div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">이동할 새 랙 선택</label>
                <select value={newSelectedRack} onChange={(e) => setNewSelectedRack(e.target.value)} className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500">
                  {racksFor(floor).map(r => (<option key={r} value={r}>{r}</option>))}
                </select>
              </div>
              {newSelectedRack === '직접입력' && (
                <input type="text" placeholder="예: VIP룸 1번 수납장 등" value={customNewRack} onChange={(e) => setCustomNewRack(e.target.value)} className="w-full px-3 py-2 bg-slate-950 border border-rose-500/60 rounded-xl text-sm text-white" />
              )}
            </div>
            <div className="pt-3 border-t border-slate-800 flex gap-2">
              <button onClick={() => setEditingRackWine(null)} className="flex-1 py-2 bg-slate-800 text-slate-300 rounded-xl text-xs">취소</button>
              <button onClick={handleSaveRackChange} className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold">이동 완료</button>
            </div>
          </div>
        </div>
      )}

      {/* 와인명(한글·영문) 수정 모달 */}
      {editingEnglishWine && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base flex items-center gap-1.5"><Edit3 className="w-4 h-4 text-amber-400" /> 와인명 수정</h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[240px]">{editingEnglishWine.name}</p>
              </div>
              <button onClick={() => setEditingEnglishWine(null)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">한글 와인명</label>
              <input type="text" placeholder="예: 오퍼스 원" value={inputKoreanName} onChange={(e) => setInputKoreanName(e.target.value)} className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500" />
              <label className="block text-xs font-semibold text-slate-300 pt-1">영문 와인명</label>
              <input type="text" placeholder="예: Opus One" value={inputEnglishName} onChange={(e) => setInputEnglishName(e.target.value)} className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white font-serif focus:outline-none focus:border-rose-500" />
              {editingEnglishWine.groupIds && editingEnglishWine.groupIds.length > 1 && (
                <p className="text-[length:calc(11px*var(--fs,1))] text-slate-500">같은 와인의 빈티지 {editingEnglishWine.groupIds.length}개에 함께 적용돼요.</p>
              )}
            </div>
            <div className="pt-3 border-t border-slate-800 flex gap-2">
              <button onClick={() => setEditingEnglishWine(null)} className="flex-1 py-2 bg-slate-800 text-slate-300 rounded-xl text-xs">취소</button>
              <button onClick={handleSaveEnglishName} className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold">저장</button>
            </div>
          </div>
        </div>
      )}

      {/* 사진 확대 모달 */}
      {zoomedWine && (
        <div onClick={() => setZoomedWine(null)} className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-sm w-full overflow-hidden shadow-2xl flex flex-col">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="min-w-0 pr-2">
                <span className="text-[length:calc(10px*var(--fs,1))] text-rose-400 font-bold uppercase tracking-wider block">와인 라벨 확인</span>
                <h3 className="font-bold text-white text-sm sm:text-base leading-snug truncate mt-0.5">{zoomedWine.name}</h3>
                <p className="text-xs text-slate-400 italic truncate font-serif">{zoomedWine.englishName}</p>
              </div>
              <button onClick={() => setZoomedWine(null)} className="p-1.5 bg-slate-800 rounded-xl text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 bg-slate-950/90 flex items-center justify-center max-h-[50vh] min-h-[260px]">
              <img src={zoomedWine.customImage} alt={zoomedWine.name} className="max-h-[46vh] max-w-full object-contain rounded-lg drop-shadow-2xl" />
            </div>
            <div className="p-4 bg-slate-900 border-t border-slate-800 space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div 
                  onClick={() => {
                    if (!needEdit()) return;
                    const target = zoomedWine;
                    setZoomedWine(null);
                    setEditingVintageWine(target);
                    setInputVintage(target.vintage || '');
                  }}
                  className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 cursor-pointer hover:border-amber-500/50 transition"
                  title="터치하여 빈티지 수정"
                >
                  <span className="text-[length:calc(10px*var(--fs,1))] text-slate-400 flex items-center justify-between">
                    빈티지 / 생산국 <Edit3 className="w-2.5 h-2.5 text-amber-400" />
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="font-bold text-amber-300 font-mono text-sm">{zoomedWine.vintage}</span>
                    <span className="text-slate-300">({zoomedWine.country})</span>
                  </div>
                </div>

                <div onClick={() => { if (!needEdit()) return; const target = zoomedWine; setZoomedWine(null); setEditingRackWine(target); setNewSelectedRack(target.rack); }} className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 cursor-pointer hover:border-rose-500/50 transition">
                  <span className="text-[length:calc(10px*var(--fs,1))] text-slate-400 block flex items-center justify-between">보관 랙 <Edit3 className="w-2.5 h-2.5 text-rose-400" /></span>
                  <span className="font-bold text-rose-400 text-sm">📍 {zoomedWine.rack}</span>
                </div>
                <div 
                  onClick={() => {
                    if (!needEdit()) return;
                    const target = zoomedWine;
                    setZoomedWine(null);
                    setEditingNoteWine(target);
                    setInputNote(target.note || '');
                  }}
                  className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 cursor-pointer hover:border-amber-500/50 transition col-span-2"
                >
                  <span className="text-[length:calc(10px*var(--fs,1))] text-slate-400 flex items-center justify-between">
                    비고 / 메모 <Edit3 className="w-2.5 h-2.5 text-amber-400" />
                  </span>
                  <span className="font-medium text-slate-200 text-xs truncate block mt-0.5">
                    {zoomedWine.note ? `🏷️ ${zoomedWine.note}` : '등록된 비고가 없습니다 (터치하여 입력)'}
                  </span>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => { if (!needEdit()) return; const target = zoomedWine; setZoomedWine(null); setEditingImageWine(target); }} className="flex-1 py-2.5 bg-slate-800 text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-700">
                  <Camera className="w-3.5 h-3.5 text-emerald-400" /><span>사진 변경</span>
                </button>
                <a href={`https://www.google.com/search?q=${encodeURIComponent((zoomedWine.englishName || zoomedWine.name) + ' ' + (zoomedWine.vintage !== 'NV' ? zoomedWine.vintage : '') + ' vivino')}`} target="_blank" rel="noreferrer" className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg">
                  <ExternalLink className="w-3.5 h-3.5" /><span>비비노 평점</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 사진 등록 모달 */}
      {editingImageWine && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base">와인 사진 클라우드 등록</h3>
                <p className="text-xs text-rose-400 mt-0.5 truncate max-w-xs">{editingImageWine.name} ({editingImageWine.vintage})</p>
              </div>
              <button 
                disabled={isUploadingImage}
                onClick={() => setEditingImageWine(null)} 
                className="text-slate-400 hover:text-white disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isUploadingImage ? (
              <div className="py-8 flex flex-col items-center justify-center gap-3 text-rose-400">
                <RefreshCw className="w-8 h-8 animate-spin text-rose-500" />
                <p className="text-xs font-semibold text-slate-200">사진 최적화 압축 및 저장 중...</p>
                <p className="text-[length:calc(11px*var(--fs,1))] text-slate-500">잠시만 기다려 주세요</p>
              </div>
            ) : (
              <>
                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                  <span className="text-xs font-semibold text-slate-300 block">방법 1. 구글 이미지 자동 검색</span>
                  <a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent((editingImageWine.englishName || editingImageWine.name) + ' ' + (editingImageWine.vintage !== 'NV' ? editingImageWine.vintage : '') + ' wine bottle label')}`} target="_blank" rel="noreferrer" className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition">
                    <Search className="w-3.5 h-3.5" /> <span>구글에서 라벨 사진 찾기</span>
                  </a>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                  <span className="text-xs font-semibold text-slate-300 block">방법 2. 이미지 주소(URL) 붙여넣기</span>
                  <div className="flex gap-2">
                    <input type="url" placeholder="https://... 이미지 주소" value={inputImageUrl} onChange={(e) => setInputImageUrl(e.target.value)} className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500" />
                    <button type="button" onClick={() => inputImageUrl.trim() && handleSaveImage(inputImageUrl.trim())} className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold shrink-0 transition">적용</button>
                  </div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                  <span className="text-xs font-semibold text-slate-300 block">방법 3. 카메라 촬영 / 앨범 사진</span>
                  <label className="w-full py-2 px-3 bg-slate-800 hover:bg-slate-750 active:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border border-slate-700 transition">
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    <span>카메라로 촬영 / 앨범에서 선택</span>
                    <input type="file" accept="image/*" onChange={handleImageFileUpload} className="hidden" />
                  </label>
                </div>

                {editingImageWine.customImage && (
                  <button type="button" onClick={() => handleSaveImage(null)} className="w-full py-2 text-red-400 hover:bg-red-950/30 rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition">
                    <Trash2 className="w-3.5 h-3.5" /> <span>등록된 사진 삭제</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* 와인 추가 모달 */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-rose-500" />
                <h3 className="text-base sm:text-lg font-bold text-white">현장 와인 신규 등록 (클라우드 즉시 반영)</h3>
              </div>
              <button onClick={() => setShowAddModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAddNewWine} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto max-h-[75vh]">
              <input ref={scanInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleScanPhoto} />
              <button
                type="button"
                disabled={scanState.busy}
                onClick={() => scanInputRef.current?.click()}
                className="w-full rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 px-3 py-3 text-left text-white flex items-center gap-3"
              >
                <Camera className="w-5 h-5 shrink-0" />
                <span className="min-w-0">
                  <b className="block text-[length:calc(13.5px*var(--fs,1))]">{scanState.busy ? '사진 읽는 중… (5~30초)' : '사진으로 채우기'}</b>
                  <span className="block text-[length:calc(11.5px*var(--fs,1))] text-sky-100">라벨 사진을 고르면 와인명 · 빈티지 · 원산지를 채워요. 앞면·뒷면이나 여러 병을 한 번에(최대 {MAX_SCAN_PHOTOS}장) 골라도 돼요. 목록 사진도 돼요.</span>
                </span>
              </button>
              {scanState.info && <p className="rounded-xl border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-xs text-sky-100 leading-relaxed">{scanState.info}</p>}
              {scanState.warn && <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100 leading-relaxed">{scanState.warn}</p>}
              {newWineForm.image && (
                <div className="flex items-center gap-2.5 text-xs text-slate-400">
                  <img src={newWineForm.image} alt="" className="w-10 h-14 object-cover rounded-md border border-slate-700" />
                  이 사진이 와인 사진으로 함께 저장돼요.
                  <button type="button" onClick={() => setNewWineForm(f => ({ ...f, image: null }))} className="ml-auto underline underline-offset-2 hover:text-white">빼기</button>
                </div>
              )}
              <button type="button" onClick={() => setShowBulkAdd(true)} className="w-full rounded-xl border border-dashed border-slate-600 px-3 py-2.5 text-left text-[length:calc(12.5px*var(--fs,1))] text-slate-300 hover:border-rose-400/60 hover:text-white">
                <b className="text-slate-100">여러 와인 한 번에 등록</b> · 엑셀이나 목록을 복사해 붙여넣기 ›
              </button>
              <button type="button" onClick={() => { setShowAddModal(false); setShowTemplateImport(true); }} className="w-full rounded-xl border border-dashed border-slate-600 px-3 py-2.5 text-left text-[length:calc(12.5px*var(--fs,1))] text-slate-300 hover:border-rose-400/60 hover:text-white">
                <b className="text-slate-100">엑셀 양식으로 등록</b> · 양식을 내려받아 적고 올리기 ›
              </button>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">와인명 (한글) *</label>
                <input
                  type="text"
                  required
                  placeholder="예: 샤또 마고, 오퍼스 원 등"
                  value={newWineForm.name}
                  onChange={(e) => setNewWineForm({ ...newWineForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">영문 와인명 (선택, 비워두면 자동 매칭)</label>
                <input
                  type="text"
                  placeholder="예: Opus One, Château Margaux"
                  value={newWineForm.englishName}
                  onChange={(e) => setNewWineForm({ ...newWineForm, englishName: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white font-serif placeholder-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">원산지 (국가)</label>
                  <select value={newWineForm.country} onChange={(e) => setNewWineForm({ ...newWineForm, country: e.target.value })} className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500">
                    <option value="프랑스">🇫🇷 프랑스</option><option value="미국">🇺🇸 미국</option><option value="이탈리아">🇮🇹 이탈리아</option>
                    <option value="스페인">🇪🇸 스페인</option><option value="호주">🇦🇺 호주</option><option value="칠레">🇨🇱 칠레</option><option value="포르투갈">🇵🇹 포르투갈</option><option value="기타">🍷 기타</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">빈티지</label>
                  <input type="text" placeholder="예: 2018 또는 NV" value={newWineForm.vintage} onChange={(e) => setNewWineForm({ ...newWineForm, vintage: e.target.value })} className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">보관 랙</label>
                  <select value={newWineForm.rack} onChange={(e) => setNewWineForm({ ...newWineForm, rack: e.target.value })} className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-rose-500">
                    {racksFor(floor).map(r => (<option key={r} value={r}>{r}</option>))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">입고 수량</label>
                  <input type="number" min="1" value={newWineForm.qty} onChange={(e) => setNewWineForm({ ...newWineForm, qty: Number(e.target.value) })} className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white font-mono" />
                </div>
              </div>
              {newWineForm.rack === '직접입력' && (
                <input type="text" placeholder="보관 구역 직접 입력" value={newWineForm.customRack} onChange={(e) => setNewWineForm({ ...newWineForm, customRack: e.target.value })} className="w-full px-3.5 py-2.5 bg-slate-950 border border-rose-500/50 rounded-xl text-sm text-white" />
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">비고 (선택)</label>
                <input type="text" placeholder="매그넘, 선물용 등" value={newWineForm.note} onChange={(e) => setNewWineForm({ ...newWineForm, note: e.target.value })} className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white" />
              </div>
              <div className="pt-3 border-t border-slate-800 flex gap-2">
                <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 py-2.5 bg-slate-800 text-slate-300 rounded-xl text-sm">취소</button>
                <button type="submit" className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-sm font-bold shadow-lg">등록 완료</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkAdd && (
        <BulkAdd
          racks={racksFor(floor)}
          defaultRack={floorRack(floor)}
          initialText={bulkPrefill?.text || ''}
          images={bulkPrefill?.images || {}}
          notice={bulkPrefill?.notice || ''}
          onClose={() => { setShowBulkAdd(false); setBulkPrefill(null); }}
          onSubmit={async (args) => { await handleBulkAdd(args); setBulkPrefill(null); }}
        />
      )}

      {showTemplateImport && (
        <TemplateImport
          floor={floor}
          placeLabel={floorLabel(floor)}
          racks={racksFor(floor)}
          defaultRack={floorRack(floor)}
          stock={floorStock}
          XLSX={XLSX}
          onClose={() => setShowTemplateImport(false)}
          onSubmit={handleTemplateImport}
        />
      )}

      {showPhotoBulk && (
        <PhotoBulkAttach
          stock={floorStock}
          placeLabel={floorLabel(floor)}
          compress={compressImageFile}
          onSave={handleBulkPhoto}
          onClose={(n) => { setShowPhotoBulk(false); if (n) showToast(`${n}종에 사진을 붙였어요`); }}
        />
      )}

      {showEnglishBulk && (
        <EnglishBulkEdit
          stock={floorStock}
          placeLabel={floorLabel(floor)}
          onClose={() => setShowEnglishBulk(false)}
          onSubmit={handleEnglishBulk}
        />
      )}

      {/* 변경 이력 모달 */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl">
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-amber-400" />
                <h3 className="text-base sm:text-lg font-bold text-white">{floorLabel(floor)} 변경 이력 ({floorLogs.length}건)</h3>
              </div>
              <button onClick={() => setShowLogModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-4 pt-3 space-y-2">
              <p className="text-xs text-slate-400">수정 이력은 삭제되지 않습니다. 로그인 도입 전 기록은 수정자를 확인할 수 없어요.</p>
              <input aria-label="수정자 또는 와인 검색" placeholder="수정자 이름 / 와인명 검색" value={logFilter} onChange={e => setLogFilter(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 p-2 text-sm text-white" />
            </div>
            <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-3">
              {floorLogs.filter(log => !logFilter || log.actorName.includes(logFilter) || log.name?.includes(logFilter)).map(log => (
                <div key={log.logId} className="bg-slate-950 border border-slate-800/90 rounded-xl p-3 sm:p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-[length:calc(10px*var(--fs,1))] font-bold ${
                        log.changeType === '위치이동' ? 'bg-purple-500/20 text-purple-300' :
                        log.changeType === '비고수정' ? 'bg-amber-500/20 text-amber-300' :
                        log.changeType === '빈티지수정' ? 'bg-amber-500/20 text-amber-300' :
                        log.changeType.includes('등록') ? 'bg-emerald-500/20 text-emerald-300' :
                        log.changeType.includes('입고') ? 'bg-blue-500/20 text-blue-300' : 'bg-rose-500/20 text-rose-300'
                      }`}>
                        {log.changeType}
                      </span>
                      <span className="text-[length:calc(11px*var(--fs,1))] text-slate-400 font-mono">{log.time} · {log.actorName}</span>
                    </div>
                    <p className="font-semibold text-white text-xs sm:text-sm truncate">{log.name} ({log.vintage})</p>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono">{log.reason}</p>
                  </div>
                  {log.canUndo && !historyLogs.some(item => item.undoOf === log.logId) && <button disabled={!!undoing} onClick={() => handleUndo(log)} className="flex items-center gap-1 px-3 py-1.5 bg-slate-800 text-amber-300 rounded-lg text-xs font-semibold shrink-0 border border-amber-500/30">
                    <RotateCcw className="w-3.5 h-3.5" /> <span>되돌리기</span>
                  </button>}
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-slate-800 flex justify-between gap-3">
              {hasMoreLogs && <button disabled={loadingLogs} onClick={loadOlderLogs} className="text-sm text-rose-300">{loadingLogs ? '불러오는 중…' : '이전 기록 더 보기'}</button>}
              <button onClick={() => setShowLogModal(false)} className="px-4 py-2 bg-slate-800 text-white rounded-xl text-xs font-medium">닫기</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Offline PII detector (ES module port of app/pii_detector.py).
 *
 * Differences from the Python version:
 *  - No jieba POS tagging. Instead, once a NAME is found via label / salutation context,
 *    every other occurrence of that same name in the text is redacted too ("propagation").
 */
import { CATEGORY_LOOKUP } from "./categories.js";
import { parseKeywordRules } from "./keyword_rules.js";
import { isValidCnId, isValidHkId, isValidIban, isValidLuhn, isValidTwId, isValidTwTaxId } from "./validators.js";

// ---------------------------------------------------------------------------
// Name data
// ---------------------------------------------------------------------------
const COMMON_SURNAMES = new Set(
  Array.from(
    "陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾游彭詹胡施沈余盧梁趙顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬董唐藍蔣石古紀姚連馮歐程湯黃田康姜汪白鄒尤巫鐘黎涂龔嚴韓袁金童陸夏柳邵" +
      "趙錢孫李周吳鄭王馮陳褚衛蔣沈韓楊朱秦尤許何呂施張孔曹嚴華金魏陶姜戚謝鄒喻柏水竇章雲蘇潘葛奚範彭郎魯韋昌馬苗鳳花方俞任袁柳酆鮑史唐費廉岑薛雷賀倪湯滕殷羅畢郝鄔安常樂于時傅皮卞齊康伍餘元卜顧孟平黃和穆蕭尹姚邵湛汪祁毛禹狄米貝明臧計伏成戴談宋茅龐熊紀舒屈項祝董梁杜阮藍閔席季麻強賈路婁危江童顏郭梅盛林刁鍾徐邱駱高夏蔡田樊胡凌霍虞萬支柯昝管盧莫經房裘繆干解應宗丁宣賁鄧鬱單杭洪包諸左石崔吉鈕龔程嵇邢滑裴陸榮翁荀羊於惠甄麴家封芮羿儲靳汲邴糜松井段富巫烏焦巴弓牧隗山谷車侯宓蓬全郗班仰秋仲伊宮寧仇欒暴甘鈄厲戎祖武符劉景詹束龍葉幸司韶郜黎薊薄印宿白懷蒲台從鄂索咸籍賴卓藺屠蒙池喬陰鬱胥能蒼雙聞莘黨翟譚貢勞逄姬申扶堵冉宰酈雍卻璩桑桂濮牛壽通邊扈燕冀郟浦尚農溫別莊晏柴瞿閻充慕連茹習宦艾魚容向古易慎戈廖庚終暨居衡步都耿滿弘匡國文寇廣祿闕東歐殳沃利蔚越夔隆師鞏厙聶晁勾敖融冷訾辛闞那簡饒空曾毋沙乜養鞠須豐巢關蒯相查後荊紅游竺權逯蓋益桓公",
  ),
);
const COMPOUND_SURNAMES = new Set([
  "歐陽", "司馬", "上官", "諸葛", "東方", "皇甫", "令狐", "夏侯", "慕容",
  "宇文", "長孫", "司徒", "司空", "端木", "公孫", "張簡", "范姜", "周陳", "陳林",
]);
const NAME_STOPWORDS = new Set([
  "台灣", "臺灣", "台北", "臺北", "新北", "桃園", "台中", "臺中", "台南", "臺南",
  "高雄", "基隆", "新竹", "嘉義", "苗栗", "彰化", "南投", "雲林", "屏東", "宜蘭",
  "花蓮", "台東", "臺東", "澎湖", "金門", "連江", "香港", "九龍", "新界", "中國",
  "北京", "上海", "廣州", "深圳", "先生", "小姐", "女士", "醫師", "醫生", "律師",
  "老師", "教授", "經理", "主任", "院長", "同學", "公司", "企業", "銀行", "醫院",
  "診所", "學校", "大學", "政府", "機關", "部門", "單位", "客服", "系統", "帳號",
  "密碼", "地址", "住址", "電話", "手機", "信箱", "日期", "生日", "姓名", "名字",
  "發票", "收據", "訂單", "明細", "金額", "合計", "總計", "備註", "說明", "問題",
  "資料", "檔案", "圖片", "文件", "內容", "結果", "如下", "以上", "目前", "今天",
  "昨天", "明天", "本人", "對方", "客戶", "使用者", "管理員", "工程師", "助理",
  "金鑰", "密鑰", "金融", "方案", "江湖", "高手", "馬上", "馬路",
  "林森", "中山", "中正", "忠孝", "仁愛", "信義", "和平", "民權", "民生", "民族",
  "光復", "建國", "復興", "博愛", "中華", "成功", "大同", "大安", "萬華", "松山",
  "士林", "北投", "內湖", "南港", "文山", "板橋", "三重", "中和", "永和", "新莊",
]);
const FIELD_BOUNDARY_WORDS = [
  "身分證", "身份證", "證號", "電話", "手機", "行動", "市話", "地址", "住址",
  "戶籍", "通訊", "電子郵件", "信箱", "Email", "EMAIL", "email", "出生", "生日",
  "性別", "年齡", "帳號", "統編", "統一編號", "卡號", "備註", "職業", "科別",
];

// ---------------------------------------------------------------------------
// Regex patterns (all use the `d` flag so we can read exact group indices)
// ---------------------------------------------------------------------------
const R = String.raw;

const RE_TW_ID = /(?<![A-Za-z0-9])([A-Z][1289ABCD](?:\s?\d){8})(?![A-Za-z0-9])/gd;
const RE_HK_ID = /(?<![A-Za-z0-9])([A-Z]{1,2}\d{6}\s*\(?[0-9A]\)?)(?![A-Za-z0-9])/gd;
const RE_CN_ID =
  /(?<![0-9])([1-8]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx])(?![0-9A-Za-z])/gd;
const RE_PASSPORT_NHI =
  /(?:護照號碼?|Passport\s*(?:No\.?|Number|#)?|健保卡號?|NHI\s*(?:No\.?)?)\s*[:：#\s]?\s*(\d{4}\s\d{4}\s\d{4}|[A-Z0-9]{8,14})/gid;
const RE_HK_BRN =
  /(?:商業登記證?|BRN|Business\s*Reg(?:istration)?\s*(?:No\.?|Number)?)\s*[:：#]?\s*(\d{8}(?:-\d{3})?)(?![0-9A-Za-z])/gid;

const RE_TW_MOBILE = /(?<![0-9A-Za-z])((?:\+?886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3})(?![0-9A-Za-z])/gd;
const RE_TW_LANDLINE =
  /(?<![0-9A-Za-z])((?:\+?886[-\s]?|\(?0[2-8]\d?\)?[-\s]?)\d{3,4}[-\s]?\d{4})(?![0-9A-Za-z])/gd;
const RE_CN_MOBILE = /(?<![0-9A-Za-z])((?:\+?86[-\s]?)?1[3-9]\d[-\s]?\d{4}[-\s]?\d{4})(?![0-9A-Za-z])/gd;
const RE_HK_PHONE = /(?<![0-9A-Za-z])(\+?852[-\s]?[2356789]\d{3}[-\s]?\d{4})(?![0-9A-Za-z])/gd;
const RE_HK_LOCAL_PHONE = /(?<![0-9A-Za-z\-])([2356789]\d{3}[-\s]\d{4})(?![0-9A-Za-z\-])/gd;
const RE_PHONE_CONTEXT =
  /(?:電話|手機|行動電話|市話|傳真|聯絡電話|連絡電話|Tel|Telephone|Phone|Mobile|Cell|Fax|WhatsApp)\s*[:：#]?\s*(\+?[\d()\-\s]{7,20}\d)/gid;

const RE_EMAIL = /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/gd;

const TW_CITIES =
  "[台臺]北市|新北市|桃園市|[台臺]中市|[台臺]南市|高雄市|基隆市|" +
  "新竹[市縣]|嘉義[市縣]|苗栗縣|彰化縣|南投縣|雲林縣|屏東縣|宜蘭縣|花蓮縣|[台臺]東縣|澎湖縣|金門縣|連江縣";
const RE_TW_ADDRESS = new RegExp(
  R`(?:\d{3,6}\s*)?(?:${TW_CITIES})` +
    R`(?:[\u4e00-\u9fff]{1,4}[區鄉鎮市])?` +
    R`(?:[\u4e00-\u9fff]{1,4}[村里])?` +
    R`(?:[\u4e00-\u9fff0-9零一二三四五六七八九十]+(?:[路街道段巷弄]|大道))+` +
    R`(?:[0-9零一二三四五六七八九十]+(?:[-之][0-9]+)?號)?` +
    R`(?:[0-9零一二三四五六七八九十]+[樓Ff](?:之[0-9]+)?)?` +
    R`(?:[0-9A-Za-z]+室)?`,
  "gud",
);
const RE_TW_PARTIAL_ADDR = new RegExp(
  R`(?<![\u4e00-\u9fff])(?:[\u4e00-\u9fff]{1,3}[區鄉鎮市])` +
    R`[\u4e00-\u9fff0-9零一二三四五六七八九十]+(?:[路街道段]|大道)` +
    R`(?:[\u4e00-\u9fff0-9\-之樓室巷弄號]{1,24}[號樓室])`,
  "gud",
);
const RE_HK_ADDRESS = new RegExp(
  R`(?:香港|九龍|新界)[\u4e00-\u9fffA-Za-z0-9\s,，\-]{2,36}?(?:道|街|路|邨|苑|大廈|中心|廣場|樓|室|座)` +
    R`(?:[\u4e00-\u9fffA-Za-z0-9\s,，\-]{0,20}(?:樓|室|座|室))?`,
  "gud",
);
const RE_CN_ADDRESS = new RegExp(
  R`(?:[\u4e00-\u9fff]{2,5}(?:省|自治區)|(?:北京市|上海市|天津市|重慶市|重庆市))` +
    R`(?:[\u4e00-\u9fff]{1,5}[市州盟])?` +
    R`(?:[\u4e00-\u9fff]{1,5}[區区縣县旗])` +
    R`[\u4e00-\u9fff0-9\-]{2,30}(?:路|街|道|巷|胡同|弄|村|號|号|樓|楼|室)`,
  "gud",
);
const RE_EN_ADDRESS = new RegExp(
  R`\b\d{1,6}\s+(?:Queensway|Kingsway|Broadway|Causeway|[A-Za-z0-9.\s]{2,42}\b(?:Street|St|Road|Rd|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Parkway|Pkwy|Highway|Hwy|Square|Sq|Terrace|Crescent|Cres|Esplanade|Promenade|Parade|Quay))\b\.?` +
    R`(?:[,\s]+(?:Apt|Suite|Ste|Unit|#)\s*[A-Za-z0-9\-]+)?` +
    R`(?:[,\s]+[A-Za-z\s]{2,24})?` +
    R`(?:[,\s]+[A-Z]{2}\s+\d{5}(?:-\d{4})?)?`,
  "gid",
);
const RE_ADDR_CONTEXT =
  /(?:通訊地址|戶籍地址|收件地址|寄送地址|聯絡地址|地址|住址|Address)\s*[:：]\s*([^\n\r;；，。]{5,120})/gid;

const NAME_LABELS =
  "姓名|名字|收件人|寄件人|申請人|立書人|病人姓名?|患者姓名?|聯絡人|連絡人|" +
  "戶名|持卡人|簽收人|立約人|當事人|員工姓名|客戶姓名|受款人|負責人|" +
  R`Full\s*Name|Patient\s*Name|Recipient|Name`;
const RE_NAME_CONTEXT_CJK = new RegExp(
  R`(?:${NAME_LABELS})\s*[:：]?\s*([\u4e00-\u9fff]{2,4})(?=$|[\s,，。；;、()（）\[\]0-9A-Za-z]|${FIELD_BOUNDARY_WORDS.join("|")})`,
  "gud",
);
const RE_NAME_CONTEXT_EN =
  /(?:Full\s*Name|Patient\s*Name|Member\s*Name|Recipient|Name)\s*[:：]\s*([A-Z][A-Za-z'\-]+(?:,?[ \t]+[A-Z][A-Za-z'\-]+){1,3})\b/gd;
const RE_SALUTATION =
  /(?<![\u4e00-\u9fff])([\u4e00-\u9fff]{2,4})(?=先生|小姐|女士|醫師|醫生|律師|老師|教授|經理|主任|院長)/gud;

const RE_CARD_CANDIDATE = /(?<![0-9A-Za-z])((?:\d{4}[-\s]?){3}\d{1,7}|\d{13,19})(?![0-9A-Za-z])/gd;
const D = R`[-\u2010-\u2015\u2212\uff0d]`;
const RE_BANK_CONTEXT = new RegExp(
  R`(?:銀行帳號|匯款帳號|轉帳帳號|轉帳代號|存簿帳號|帳戶號碼?|帳號|戶號|` +
    R`戶口(?:號碼)?|儲蓄(?:戶口)?|支票戶口|綜合理財(?:戶口)?|客戶號碼|局號|` +
    R`A/C(?:\s*No\.?)?|(?:Savings?|Current)\s*(?:Account|A/C)|` +
    R`Customer\s*(?:No\.?|Number|ID)|Account\s*(?:No\.?|Number)?)` +
    R`\s*[:：#]?\s*(\d[\d\-\u2010-\u2015\u2212\uff0d\s]{7,20}\d)`,
  "gid",
);
const TW_BANK_CODES =
  "004|005|006|007|008|009|011|012|013|016|017|021|048|050|052|053|081|103|" +
  "700|803|805|806|807|808|809|810|812|816|822";
const RE_HK_TW_BANK_STRUCTURED = new RegExp(
  R`(?<![0-9A-Za-z\-\u2010-\u2015\u2212\uff0d])(` +
    R`\d{3}${D}\d{3}${D}\d${D}\d{8}|` +
    R`\d{3}${D}\d{3}${D}\d${D}\d{6}${D}\d|` +
    R`\d{3}${D}\d{6}${D}\d{3}|` +
    R`\d{3}${D}\d${D}\d{6}${D}\d|` +
    R`\d{3}${D}\d{2}${D}\d{5,6}${D}\d|` +
    R`\d{3}${D}\d{5}${D}\d{2}|` +
    R`\d${D}\d{10}${D}\d|` +
    R`\d{3}${D}\d{11}|` +
    R`\d{9}${D}\d{3}|` +
    R`\d{7}${D}\d{7}|` +
    R`\d{6}${D}\d[ \t]+\d{6}${D}\d|` +
    R`(?:${TW_BANK_CODES})${D}\d{10,14}` +
    R`)(?![0-9A-Za-z\-\u2010-\u2015\u2212\uff0d])`,
  "gd",
);
const RE_IBKR_ACCOUNT = /(?<![A-Za-z0-9])(U\d{7,8}|DU\d{6,8})(?![A-Za-z0-9])/gd;
const RE_BROKER_CONTEXT =
  /(?:牛牛號|Moomoo\s*ID|富途(?:賬號|帳號|帳戶號碼?)|證券(?:賬號|帳號|帳戶號碼?|戶口)|交易(?:賬號|帳號|帳戶)|Broker(?:age)?\s*(?:Account|ID|No\.?))\s*[:：#]?\s*(\d[\d\-\u2010-\u2015\u2212\uff0d\s]{4,18}\d)/gid;
const RE_FPS_CONTEXT = /(?:FPS(?:\s*ID)?|轉數快(?:識別碼)?)\s*[:：#]?\s*([A-Za-z0-9._%+\-@]{6,40})/gid;
const RE_IBAN = /(?<![A-Za-z0-9])([A-Z]{2}\d{2}[A-Z0-9]{11,30})(?![A-Za-z0-9])/gd;
const RE_SWIFT_CONTEXT = /(?:SWIFT(?:\s*Code)?|BIC)\s*[:：#]?\s*([A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/gid;
const RE_TAX_ID_CONTEXT = /(?:統一編號|統編|Tax\s*ID)\s*[:：#]?\s*(\d{8})\b/gid;

const SECRET_PATTERNS = [
  [/\bsk-(?:proj-|ant-)?[A-Za-z0-9_\-]{20,}\b/gd, 0.99, "regex"],
  [/\bAIza[0-9A-Za-z_\-]{35}\b/gd, 0.99, "regex"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/gd, 0.99, "regex"],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}\b/gd, 0.99, "regex"],
  [/\bAKIA[0-9A-Z]{16}\b/gd, 0.99, "regex"],
  [/\bxox[baprs]-[0-9A-Za-z\-]{10,}\b/gd, 0.99, "regex"],
  [/\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/gd, 0.98, "regex"],
  [/\bBearer\s+([A-Za-z0-9._\-]{20,})\b/gd, 0.95, "regex"],
  [
    /(?:API_?KEY|SECRET_?KEY|ACCESS_?TOKEN|AUTH_?TOKEN|PASSWORD|PASSWD|PRIVATE_?KEY)\s*[:=]\s*['"]?([^\s'"\n\r]{6,})['"]?/gid,
    0.95,
    "context",
  ],
];
const RE_IPV4 =
  /(?<![0-9A-Za-z.])((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})(?![0-9.])/gd;

const RE_BIRTHDATE_CONTEXT =
  /(?:出生日期|出生年月日|出生|生日|DOB|Date\s*of\s*Birth|Birth(?:day|date)?)\s*[:：]?\s*((?:民國\s*)?\d{2,4}\s*[/\-年.]\s*\d{1,2}\s*[/\-月.]\s*\d{1,2}\s*日?)/gid;

// ---------------------------------------------------------------------------
// HK / English abbreviated addresses (RM, HSE, CRT, BLK, FLAT, RD ...)
// ---------------------------------------------------------------------------
const ADDR_STRONG_TOKENS = [
  "RM", "ROOM", "FLAT", "FLT", "UNIT", "SUITE", "HSE", "HOUSE", "CRT", "COURT",
  "RD", "ROAD", "ST", "STREET", "AVE", "AVENUE", "BLK", "BLOCK", "TWR", "TOWER",
  "BLDG", "BUILDING", "EST", "ESTATE", "GDN", "GDNS", "GARDEN", "GARDENS",
  "MANSION", "MANSIONS", "CTR", "CENTRE", "CENTER", "PLAZA", "LANE", "LN",
  "TERR", "TERRACE", "VILLA", "VILLAS", "VILLAGE", "FLOOR", "FL", "PHASE", "PH",
  "PARKWAY", "PKWY", "DRIVE", "DR", "PLACE", "PL", "SQUARE", "SQ", "MTN",
  "QUEENSWAY", "KINGSWAY", "BROADWAY", "CAUSEWAY", "CRESCENT", "ESPLANADE", "PROMENADE",
];
const ADDR_UNIT_TOKENS = new Set([
  "RM", "ROOM", "FLAT", "FLT", "UNIT", "SUITE", "BLK", "BLOCK", "TWR", "TOWER",
  "FL", "FLOOR", "PHASE", "PH", "HSE", "HOUSE",
]);
const ADDR_AMBIGUOUS = new Set([
  "ST", "DR", "LN", "PL", "PH", "FL", "SQ", "MTN", "UNIT", "HOUSE", "COURT", "PLACE", "DRIVE", "FLOOR", "ROOM",
]);
const SINGLE_STREET_TOKENS = new Set(["ST", "DR", "PL", "LN", "FL", "FLOOR", "ROOM", "COURT", "HOUSE", "UNIT"]);

function tokenAlternatives() {
  const parts = [];
  for (const tok of ADDR_STRONG_TOKENS) {
    parts.push(tok, tok[0] + tok.slice(1).toLowerCase());
  }
  parts.sort((a, b) => b.length - a.length);
  return parts.join("|");
}

// Common HK & TW districts / cities (English & Chinese)
const HK_TW_DISTRICTS_EN = [
  // Hong Kong Island
  "CAUSEWAY BAY", "QUARRY BAY", "SAI WAN HO", "SHAU KEI WAN", "SIU SAI WAN",
  "NORTH POINT", "FORTRESS HILL", "HAPPY VALLEY", "KENNEDY TOWN", "SHEUNG WAN",
  "SAI YING PUN", "POK FU LAM", "MID-LEVELS", "ABERDEEN", "AP LEI CHAU",
  "WONG CHUK HANG", "REPULSE BAY", "CHAI WAN", "TAI HANG", "TIN HAU",
  "ADMIRALTY", "WAN CHAI", "TAI KOO", "THE PEAK", "CENTRAL", "STANLEY", "SHEK O",
  // Kowloon
  "TSIM SHA TSUI", "PRINCE EDWARD", "SHAM SHUI PO", "CHEUNG SHA WAN", "LAI CHI KOK",
  "SHEK KIP MEI", "KOWLOON TONG", "KOWLOON CITY", "KOWLOON BAY", "SAN PO KONG",
  "WONG TAI SIN", "DIAMOND HILL", "NGAR TAU KOK", "NGAU TAU KOK", "SAU MAU PING",
  "TSZ WAN SHAN", "TO KWA WAN", "HO MAN TIN", "YAU MA TEI", "LEI YUE MUN",
  "MONG KOK", "HUNG HOM", "CHOI HUNG", "KWUN TONG", "LAM TIN", "YAU TONG",
  "MEI FOO", "WHAMPOA", "LOK FU", "KAI TAK", "JORDAN", "TST",
  // New Territories & Islands
  "NEW TERRITORIES", "TSEUNG KWAN O", "CLEAR WATER BAY", "DISCOVERY BAY",
  "TIN SHUI WAI", "MA ON SHAN", "CHEUNG CHAU", "LAMMA ISLAND", "TUNG CHUNG",
  "LOHAS PARK", "SHEUNG SHUI", "KWAI CHUNG", "KWAI FONG", "KWAI HING",
  "TSUEN WAN", "TUEN MUN", "YUEN LONG", "SHA TIN", "SHATIN", "TAI WAI",
  "FO TAN", "TAI PO", "FANLING", "TSING YI", "HANG HAU", "PO LAM",
  "SAI KUNG", "LANTAU", "TKO",
  // Taiwan cities / counties / common districts
  "NEW TAIPEI", "KAOHSIUNG", "TAICHUNG", "TAOYUAN", "HSINCHU", "KEELUNG",
  "CHANGHUA", "PINGTUNG", "HUALIEN", "TAITUNG", "CHIAYI", "MIAOLI",
  "NANTOU", "YUNLIN", "TAINAN", "TAIPEI", "YILAN", "PENGHU", "KINMEN", "MATSU",
  "ZHONGZHENG", "ZHONGSHAN", "XINZHUANG", "SANCHONG", "SONGSHAN", "NANGANG",
  "WENSHAN", "BANQIAO", "ZHONGHE", "XINDIAN", "TUCHENG", "TAMSUI", "DANSHUI",
  "ZUOYING", "QIANZHEN", "XINYI", "DA'AN", "DAAN", "NEIHU", "SHILIN",
  "BEITOU", "WANHUA", "DATONG", "YONGHE", "LUZHOU", "XIZHI", "LINKOU",
  "ZHONGLI", "XITUN", "BEITUN", "NANTUN", "LINGYA", "SANMIN",
].sort((a, b) => b.length - a.length);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const DISTRICTS_EN_ALT = HK_TW_DISTRICTS_EN.map((d) => escapeRe(d).replace(/ /g, "\\s+")).join("|");

const HK_TW_DISTRICTS_ZH = [
  "香港島", "港島", "九龍塘", "九龍城", "九龍灣", "九龍", "新界",
  "銅鑼灣", "炮台山", "西灣河", "筲箕灣", "小西灣", "西營盤", "堅尼地城",
  "香港仔", "鴨脷洲", "黃竹坑", "跑馬地", "中環", "金鐘", "灣仔", "天后",
  "北角", "鰂魚涌", "太古", "柴灣", "上環", "半山", "赤柱",
  "尖沙咀", "油麻地", "深水埗", "長沙灣", "荔枝角", "石硤尾", "土瓜灣",
  "何文田", "新蒲崗", "黃大仙", "鑽石山", "牛頭角", "秀茂坪", "慈雲山",
  "佐敦", "旺角", "太子", "美孚", "紅磡", "黃埔", "彩虹", "觀塘",
  "藍田", "油塘", "樂富", "啟德",
  "馬鞍山", "天水圍", "將軍澳", "愉景灣", "沙田", "大圍", "火炭", "大埔",
  "粉嶺", "上水", "屯門", "元朗", "荃灣", "葵涌", "葵芳", "葵興",
  "青衣", "坑口", "寶琳", "康城", "西貢", "東涌",
  "信義區", "大安區", "中山區", "中正區", "松山區", "內湖區", "士林區",
  "北投區", "萬華區", "南港區", "文山區", "大同區",
  "台北", "臺北", "新北", "桃園", "台中", "臺中", "台南", "臺南",
  "高雄", "基隆", "新竹", "苗栗", "彰化", "南投", "雲林", "嘉義",
  "屏東", "宜蘭", "花蓮", "台東", "臺東", "澎湖", "金門", "馬祖",
  "板橋", "中和", "永和", "新莊", "三重", "新店", "土城", "蘆洲",
  "汐止", "淡水", "林口", "中壢", "西屯", "北屯", "南屯", "左營",
  "苓雅", "前鎮", "三民",
].sort((a, b) => b.length - a.length);
const DISTRICTS_ZH_ALT = HK_TW_DISTRICTS_ZH.map(escapeRe).join("|");
const REGION_CORE_ALT = R`(?:HONG\s*KONG|H\.K\.|HK|KOWLOON|KLN|NEW\s*TERRITORIES|N\.T\.|NT|MACAU|MACAO|TAIWAN|ROC|TW)`;

const RE_ADDR_TOKEN = new RegExp(
  R`(?<![A-Za-z0-9])(?:${tokenAlternatives()}|G/F|\d{1,3}\s?/\s?F)(?![A-Za-z])\.?`,
  "gd",
);
const RE_ADDR_REGION_TAIL = new RegExp(
  R`(?:[ \t,\n]+(?:${DISTRICTS_EN_ALT}|${REGION_CORE_ALT}))+(?![A-Za-z])`,
  "iy",
);
const RE_ADDR_NEXT_UNIT = /[ \t]*[A-Za-z0-9][A-Za-z0-9\-/]{0,5}\b/y;
const RE_ADDR_GAP_OK = /^[A-Za-z0-9 ,./\-&'()#:\n]*$/;
const RE_BLANK_LINE = /\n[ \t]*\n/;
const RE_HK_REGION_WORDS = new RegExp(
  R`(?<![A-Za-z])(?:${DISTRICTS_EN_ALT}|${REGION_CORE_ALT})(?![A-Za-z])|(?:${DISTRICTS_ZH_ALT})`,
  "i",
);
const RE_DISTRICT_REGION_LINE = new RegExp(
  R`(?<![A-Za-z])(?:${DISTRICTS_EN_ALT})[ \t,]+(?:${REGION_CORE_ALT}|TAIPEI|NEW\s+TAIPEI|TAICHUNG|TAINAN|KAOHSIUNG|TAOYUAN|HSINCHU|KEELUNG)(?![A-Za-z])\.?`,
  "gi",
);
const RE_ADDR_LEAD = /^[\sA-Z0-9\-/&'.]*$/;

function stickyAt(re, text, pos) {
  re.lastIndex = pos;
  return re.exec(text);
}

/** Find HK/English abbreviated addresses such as 'RM 1203, 12/F, WING HING HSE, 88 NATHAN RD, KLN'. */
export function detectEnAbbrevAddresses(text) {
  const results = [];
  const tokens = [...text.matchAll(RE_ADDR_TOKEN)];
  const tokEnd = (m) => m.index + m[0].length;

  if (tokens.length > 0) {
    const clusters = [[tokens[0]]];
    for (let i = 1; i < tokens.length; i++) {
      const prev = tokens[i - 1];
      const cur = tokens[i];
      const gap = text.slice(tokEnd(prev), cur.index);
      if (gap.length <= 45 && RE_ADDR_GAP_OK.test(gap) && !RE_BLANK_LINE.test(gap)) {
        clusters[clusters.length - 1].push(cur);
      } else {
        clusters.push([cur]);
      }
    }

    for (const cl of clusters) {
      const first = cl[0];
      const last = cl[cl.length - 1];
      const firstStart = first.index;

      const lookBack = text.slice(Math.max(0, firstStart - 30), firstStart);
      const cut = Math.max(
        lookBack.lastIndexOf(","),
        lookBack.lastIndexOf("\n"),
        lookBack.lastIndexOf(":"),
        lookBack.lastIndexOf("："),
        lookBack.lastIndexOf("，"),
      );
      let segStart = cut >= 0 ? firstStart - lookBack.length + (cut + 1) : firstStart - lookBack.length;
      if (!RE_ADDR_LEAD.test(text.slice(segStart, firstStart))) segStart = firstStart;
      while (segStart < firstStart && /\s/.test(text[segStart])) segStart++;

      let end = tokEnd(last);
      const lastTok = last[0].replace(/\.$/, "").toUpperCase();
      if (ADDR_UNIT_TOKENS.has(lastTok)) {
        const nxt = stickyAt(RE_ADDR_NEXT_UNIT, text, end);
        if (nxt) end += nxt[0].length;
      }
      const tail = stickyAt(RE_ADDR_REGION_TAIL, text, end);
      if (tail) end += tail[0].length;
      while (end > segStart && " ,.:;\n\r\t".includes(text[end - 1])) end--;

      const spanText = text.slice(segStart, end);
      const hasDigit = /\d/.test(spanText);
      const hasRegion = RE_HK_REGION_WORDS.test(spanText);
      const n = cl.length;
      const firstTok = first[0].replace(/\.$/, "");
      const singleOk = n === 1 && hasDigit && firstTok === firstTok.toUpperCase() && !ADDR_AMBIGUOUS.has(firstTok);
      const singleStreetOk =
        n === 1 &&
        hasDigit &&
        SINGLE_STREET_TOKENS.has(firstTok.toUpperCase()) &&
        firstTok === firstTok.toUpperCase() &&
        spanText.length >= 8;
      const singleRegionOk = n === 1 && hasRegion && firstTok === firstTok.toUpperCase() && spanText.length >= 10;
      const valid = (n >= 2 && (hasDigit || hasRegion)) || n >= 3 || singleOk || singleStreetOk || singleRegionOk;
      if (valid && end - segStart >= 4) results.push([segStart, end]);
    }
  }

  for (const m of text.matchAll(RE_DISTRICT_REGION_LINE)) {
    let s = m.index;
    let e = m.index + m[0].length;
    while (e > s && " ,.:;\t".includes(text[e - 1])) e--;
    if (e - s >= 6 && !results.some(([rs, re_]) => s >= rs && e <= re_)) {
      results.push([s, e]);
    }
  }

  return results;
}

const RE_ADDR_CONTINUATION_TOKEN = new RegExp(
  R`(?<![A-Za-z0-9])(?:${tokenAlternatives()}|G/F|\d{1,3}\s?/\s?F)(?![A-Za-z])\.?`,
  "i",
);

/** Return true if a PDF/OCR line looks like a continuation of a multi-line HK/TW address. */
export function looksLikeAddressContinuation(text) {
  const s = String(text ?? "").trim();
  if (s.length < 2 || s.length > 90) return false;
  return RE_ADDR_CONTINUATION_TOKEN.test(s) || RE_HK_REGION_WORDS.test(s);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function looksLikeChineseName(candidate) {
  if (!candidate || !/^[\u4e00-\u9fff]{2,4}$/u.test(candidate)) return false;
  if (NAME_STOPWORDS.has(candidate)) return false;
  for (const sw of NAME_STOPWORDS) {
    if (sw.length >= 2 && candidate.includes(sw)) return false;
  }
  if (candidate.length >= 3 && COMPOUND_SURNAMES.has(candidate.slice(0, 2))) return true;
  return COMMON_SURNAMES.has(candidate[0]) && (candidate.length === 2 || candidate.length === 3);
}

const CATEGORY_PRIORITY = {
  CUSTOM: 100, SECRET: 95, ID_NUMBER: 92, EMAIL: 90, FINANCIAL: 88,
  PHONE: 85, ADDRESS: 82, BIRTHDATE: 78, NAME: 72,
};

function resolveOverlaps(spans) {
  const ordered = [...spans].sort((a, b) => {
    const pa = CATEGORY_PRIORITY[a.category] ?? 50;
    const pb = CATEGORY_PRIORITY[b.category] ?? 50;
    if (pa !== pb) return pb - pa;
    const ca = Math.round(a.confidence * 1000);
    const cb = Math.round(b.confidence * 1000);
    if (ca !== cb) return cb - ca;
    return b.end - b.start - (a.end - a.start);
  });
  const kept = [];
  for (const cand of ordered) {
    if (cand.start >= cand.end) continue;
    if (!kept.some((k) => !(cand.end <= k.start || cand.start >= k.end))) kept.push(cand);
  }
  return kept.sort((a, b) => a.start - b.start);
}

const grp = (m, i) => m.indices[i];

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function trimmedSpan(rawVal, startIndex) {
  const leadTrim = rawVal.length - rawVal.trimStart().length;
  const val = rawVal.trim();
  const s = startIndex + leadTrim;
  return [s, s + val.length, val];
}

export const DEFAULT_TEXT_CATEGORIES = [
  "ID_NUMBER", "PHONE", "EMAIL", "ADDRESS", "NAME", "FINANCIAL", "SECRET", "BIRTHDATE", "CUSTOM",
];

// ---------------------------------------------------------------------------
// Detector
// ---------------------------------------------------------------------------
export function detectText(text, opts = {}) {
  if (!text) return [];
  const manualOnly = Boolean(opts.manualOnly);
  const caseSensitive = Boolean(opts.caseSensitive);
  const enabled = manualOnly
    ? new Set(["CUSTOM"])
    : opts.categories ?? new Set(DEFAULT_TEXT_CATEGORIES);
  const spans = [];
  const push = (start, end, category, value, confidence, source) =>
    spans.push({ start, end, category, text: value, confidence, source });

  // 1. Custom keywords & mapped rules (highest priority, longest first)
  if (enabled.has("CUSTOM") && (opts.customKeywords?.length || opts.customRules?.length)) {
    const rules = parseKeywordRules(
      [...(opts.customKeywords ?? []), ...(opts.customRules ?? [])],
      { caseSensitive },
    );
    const flags = caseSensitive ? "g" : "gi";
    for (const rule of rules) {
      for (const m of text.matchAll(new RegExp(escapeRegExp(rule.keyword), flags))) {
        push(m.index, m.index + m[0].length, "CUSTOM", m[0], 1.0, "custom");
      }
    }
  }

  // 2. Secrets & IPs
  if (enabled.has("SECRET")) {
    for (const [re, conf, src] of SECRET_PATTERNS) {
      for (const m of text.matchAll(re)) {
        const g = m[1] !== undefined ? 1 : 0;
        const [s, e] = grp(m, g);
        push(s, e, "SECRET", m[g], conf, src);
      }
    }
    for (const m of text.matchAll(RE_IPV4)) {
      const ip = m[1];
      if (ip === "127.0.0.1" || ip === "0.0.0.0" || ip === "255.255.255.255") continue;
      const [s, e] = grp(m, 1);
      const prefix = text.slice(Math.max(0, s - 3), s).toLowerCase();
      const suffix = text.slice(e, Math.min(text.length, e + 6)).toLowerCase();
      if (
        prefix.endsWith("v") ||
        prefix.endsWith("v.") ||
        /[a-z0-9_][\-_]$/.test(prefix) ||
        /^(?:[\-_](?:cp|py)\d|\.(?:whl|tar|zip|gz))/.test(suffix)
      ) {
        continue;
      }
      push(s, e, "SECRET", ip, 0.88, "regex");
    }
  }

  // 3. Email
  if (enabled.has("EMAIL")) {
    for (const m of text.matchAll(RE_EMAIL)) {
      push(m.index, m.index + m[0].length, "EMAIL", m[0], 0.98, "regex");
    }
  }

  // 4. ID numbers
  if (enabled.has("ID_NUMBER")) {
    const checks = [
      [RE_TW_ID, isValidTwId],
      [RE_HK_ID, isValidHkId],
      [RE_CN_ID, isValidCnId],
    ];
    for (const [re, ok] of checks) {
      for (const m of text.matchAll(re)) {
        if (!ok(m[1])) continue;
        const [s, e] = grp(m, 1);
        push(s, e, "ID_NUMBER", m[1], 0.99, "checksum");
      }
    }
    for (const m of text.matchAll(RE_PASSPORT_NHI)) {
      const [s, e] = grp(m, 1);
      push(s, e, "ID_NUMBER", m[1], 0.9, "context");
    }
    for (const m of text.matchAll(RE_HK_BRN)) {
      const [s, e] = grp(m, 1);
      push(s, e, "ID_NUMBER", m[1], 0.92, "context");
    }
  }

  // 5. Financial
  if (enabled.has("FINANCIAL")) {
    for (const m of text.matchAll(RE_CARD_CANDIDATE)) {
      if (!isValidLuhn(m[1])) continue;
      const [s, e] = grp(m, 1);
      push(s, e, "FINANCIAL", m[1], 0.97, "checksum");
    }
    for (const m of text.matchAll(RE_BANK_CONTEXT)) {
      const [gs] = grp(m, 1);
      const [s, e, val] = trimmedSpan(m[1], gs);
      const digits = val.replace(/\D/g, "");
      if (digits.length >= 8 && digits.length <= 20) {
        push(s, e, "FINANCIAL", val, 0.92, "context");
      }
    }
    for (const m of text.matchAll(RE_HK_TW_BANK_STRUCTURED)) {
      const [s, e] = grp(m, 1);
      push(s, e, "FINANCIAL", m[1], 0.93, "regex");
    }
    for (const m of text.matchAll(RE_IBKR_ACCOUNT)) {
      const [s, e] = grp(m, 1);
      push(s, e, "FINANCIAL", m[1], 0.94, "regex");
    }
    for (const m of text.matchAll(RE_BROKER_CONTEXT)) {
      const [gs] = grp(m, 1);
      const [s, e, val] = trimmedSpan(m[1], gs);
      const digits = val.replace(/\D/g, "");
      if (digits.length >= 6 && digits.length <= 20) {
        push(s, e, "FINANCIAL", val, 0.92, "context");
      }
    }
    for (const m of text.matchAll(RE_TAX_ID_CONTEXT)) {
      if (!isValidTwTaxId(m[1])) continue;
      const [s, e] = grp(m, 1);
      push(s, e, "FINANCIAL", m[1], 0.95, "checksum");
    }
    for (const m of text.matchAll(RE_FPS_CONTEXT)) {
      const [gs] = grp(m, 1);
      const [s, e, val] = trimmedSpan(m[1], gs);
      push(s, e, "FINANCIAL", val, 0.91, "context");
    }
    for (const m of text.matchAll(RE_IBAN)) {
      if (!isValidIban(m[1])) continue;
      const [s, e] = grp(m, 1);
      push(s, e, "FINANCIAL", m[1], 0.96, "checksum");
    }
    for (const m of text.matchAll(RE_SWIFT_CONTEXT)) {
      const [s, e] = grp(m, 1);
      push(s, e, "FINANCIAL", m[1], 0.9, "context");
    }
  }

  // 6. Phone numbers
  if (enabled.has("PHONE")) {
    const pats = [
      [RE_TW_MOBILE, 0.96, "regex"],
      [RE_HK_PHONE, 0.94, "regex"],
      [RE_HK_LOCAL_PHONE, 0.89, "regex"],
      [RE_CN_MOBILE, 0.93, "regex"],
      [RE_TW_LANDLINE, 0.9, "regex"],
      [RE_PHONE_CONTEXT, 0.91, "context"],
    ];
    for (const [re, conf, src] of pats) {
      for (const m of text.matchAll(re)) {
        const [gs] = grp(m, 1);
        const [s, e, val] = trimmedSpan(m[1], gs);
        const digits = val.replace(/\D/g, "");
        if (digits.length < 7 || digits.length > 15) continue;
        if (re === RE_PHONE_CONTEXT || digits.length <= 13) {
          push(s, e, "PHONE", val, conf, src);
        }
      }
    }
  }

  // 7. Addresses
  if (enabled.has("ADDRESS")) {
    const pats = [
      [RE_TW_ADDRESS, 0.95],
      [RE_CN_ADDRESS, 0.93],
      [RE_HK_ADDRESS, 0.91],
      [RE_EN_ADDRESS, 0.9],
      [RE_TW_PARTIAL_ADDR, 0.87],
    ];
    for (const [re, conf] of pats) {
      for (const m of text.matchAll(re)) {
        const [s, e, val] = trimmedSpan(m[0], m.index);
        if (val.length >= 6) push(s, e, "ADDRESS", val, conf, "regex");
      }
    }
    for (const [s, e] of detectEnAbbrevAddresses(text)) {
      push(s, e, "ADDRESS", text.slice(s, e), 0.9, "regex_abbrev");
    }
    for (const m of text.matchAll(RE_ADDR_CONTEXT)) {
      const [gs] = grp(m, 1);
      let [s, , val] = trimmedSpan(m[1], gs);
      for (const bw of FIELD_BOUNDARY_WORDS) {
        const idx = val.indexOf(bw);
        if (idx > 2) val = val.slice(0, idx).trim();
      }
      if (val.length >= 5) {
        push(s, s + val.length, "ADDRESS", val, 0.89, "context");
      }
    }
  }

  // 8. Birthdate (context required)
  if (enabled.has("BIRTHDATE")) {
    for (const m of text.matchAll(RE_BIRTHDATE_CONTEXT)) {
      const [gs] = grp(m, 1);
      const [s, e, val] = trimmedSpan(m[1], gs);
      push(s, e, "BIRTHDATE", val, 0.92, "context");
    }
  }

  // 9. Names: label context, salutation, then propagation of already-found names
  if (enabled.has("NAME")) {
    for (const m of text.matchAll(RE_NAME_CONTEXT_CJK)) {
      const [gs] = grp(m, 1);
      const [s, e, val] = trimmedSpan(m[1], gs);
      if (!NAME_STOPWORDS.has(val) && val.length >= 2) {
        push(s, e, "NAME", val, 0.94, "context");
      }
    }
    for (const m of text.matchAll(RE_NAME_CONTEXT_EN)) {
      const [gs] = grp(m, 1);
      const [s, e, val] = trimmedSpan(m[1], gs);
      push(s, e, "NAME", val, 0.92, "context");
    }
    for (const m of text.matchAll(RE_SALUTATION)) {
      const cand = m[1];
      const [, candEnd] = grp(m, 1);
      for (const length of [3, 2]) {
        if (cand.length >= length) {
          const sub = cand.slice(-length);
          if (looksLikeChineseName(sub)) {
            push(candEnd - length, candEnd, "NAME", sub, 0.88, "salutation");
            break;
          }
        }
      }
    }
    // Propagation: same name appearing elsewhere without context (replaces jieba NER).
    const known = new Set(spans.filter((s) => s.category === "NAME").map((s) => s.text));
    for (const name of known) {
      if (name.length < 2) continue;
      for (const m of text.matchAll(new RegExp(escapeRegExp(name), "g"))) {
        push(m.index, m.index + name.length, "NAME", name, 0.8, "propagated");
      }
    }
  }

  return resolveOverlaps(spans);
}

// ---------------------------------------------------------------------------
// Reversible redaction
// ---------------------------------------------------------------------------
export function redactText(text, opts = {}) {
  const caseSensitive = Boolean(opts.caseSensitive);
  const spans = detectText(text, opts);
  const excluded = new Set([...(opts.excludedOriginals ?? [])].map((s) => String(s).trim()).filter(Boolean));
  const filtered = spans.filter((s) => !excluded.has(s.text.trim()));
  const existingMappings = Array.isArray(opts.existingMappings) ? opts.existingMappings : [];
  if (filtered.length === 0) {
    return { redacted: text, mappings: existingMappings.map((m) => ({ ...m, spans: [...(m.spans ?? [])] })) };
  }

  const rules = parseKeywordRules(
    [...(opts.customKeywords ?? []), ...(opts.customRules ?? [])],
    { caseSensitive },
  );
  const replacementMap = new Map();
  for (const r of rules) {
    if (r.replacement) {
      replacementMap.set(caseSensitive ? r.keyword : r.keyword.toLowerCase(), r.replacement);
    }
  }

  const useEn = opts.lang === "en";
  const counters = {};
  const info = new Map();
  for (const m of existingMappings) {
    const key = `${m.category}\u0000${String(m.original).trim()}`;
    info.set(key, { ...m, spans: [...(m.spans ?? [])] });
    counters[m.category] = (counters[m.category] ?? 0) + 1;
  }

  for (const sp of filtered) {
    const key = `${sp.category}\u0000${sp.text.trim()}`;
    let entry = info.get(key);
    if (!entry) {
      const meta = CATEGORY_LOOKUP[sp.category];
      const lk = caseSensitive ? sp.text.trim() : sp.text.trim().toLowerCase();
      const customPh = sp.category === "CUSTOM" ? replacementMap.get(lk) : null;
      let placeholder = customPh;
      if (!placeholder) {
        counters[sp.category] = (counters[sp.category] ?? 0) + 1;
        placeholder = `[${useEn ? meta.tagEn : meta.tag}_${counters[sp.category]}]`;
        const used = new Set([...info.values()].map((v) => v.placeholder));
        while (used.has(placeholder)) {
          counters[sp.category]++;
          placeholder = `[${useEn ? meta.tagEn : meta.tag}_${counters[sp.category]}]`;
        }
      }
      entry = {
        placeholder,
        original: sp.text,
        category: sp.category,
        label: useEn ? meta.labelEn : meta.label,
        count: 0,
        spans: [],
      };
      info.set(key, entry);
    }
    entry.count++;
    entry.spans.push({ start: sp.start, end: sp.end });
  }

  const parts = [];
  let cursor = 0;
  for (const sp of filtered) {
    parts.push(text.slice(cursor, sp.start));
    parts.push(info.get(`${sp.category}\u0000${sp.text.trim()}`).placeholder);
    cursor = sp.end;
  }
  parts.push(text.slice(cursor));
  return { redacted: parts.join(""), mappings: [...info.values()] };
}

export function restoreText(text, mappings) {
  if (!text || !mappings || mappings.length === 0) return text;
  const phToOrig = new Map();
  for (const m of mappings) {
    const ph = String(m?.placeholder ?? "");
    if (ph && !phToOrig.has(ph)) phToOrig.set(ph, String(m?.original ?? ""));
  }
  if (phToOrig.size === 0) return text;
  // Single-pass longest-first alternation prevents prefix collisions and A<->B swap clobbering.
  const ordered = [...phToOrig.keys()].sort((a, b) => b.length - a.length);
  const re = new RegExp(ordered.map(escapeRegExp).join("|"), "g");
  return text.replace(re, (match) => phToOrig.get(match) ?? match);
}

"""100% offline PII detector with checksum validation, Chinese/English patterns, and reversible redaction."""

from __future__ import annotations

import re
from datetime import datetime

from app.models import CATEGORY_LOOKUP, PIICategory, TextSpan

try:
    import jieba.posseg as pseg  # type: ignore

    _JIEBA_AVAILABLE = True
except Exception:
    pseg = None
    _JIEBA_AVAILABLE = False


# ---------------------------------------------------------------------------
# Checksum validators
# ---------------------------------------------------------------------------

_TW_LETTER_WEIGHTS = {
    "A": 10, "B": 11, "C": 12, "D": 13, "E": 14, "F": 15, "G": 16, "H": 17,
    "I": 34, "J": 18, "K": 19, "L": 20, "M": 21, "N": 22, "O": 35, "P": 23,
    "Q": 24, "R": 25, "S": 26, "T": 27, "U": 28, "V": 29, "W": 32, "X": 30,
    "Y": 31, "Z": 33,
}
_TW_OLD_ARC_SECOND = {"A": 0, "B": 1, "C": 2, "D": 3}


def is_valid_tw_id(raw: str) -> bool:
    """Validate Taiwan National ID ([A-Z][12]\\d{8}) or ARC ([A-Z][ABCD89]\\d{8})."""
    value = re.sub(r"[\s-]", "", raw).upper()
    if not re.fullmatch(r"[A-Z][1289ABCD]\d{8}", value):
        return False
    first = _TW_LETTER_WEIGHTS[value[0]]
    digits: list[int] = [first // 10, first % 10]
    if value[1] in _TW_OLD_ARC_SECOND:
        digits.append(_TW_OLD_ARC_SECOND[value[1]])
    else:
        digits.append(int(value[1]))
    for ch in value[2:]:
        digits.append(int(ch))
    weights = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1]
    total = sum(d * w for d, w in zip(digits, weights))
    return total % 10 == 0


def is_valid_hk_id(raw: str) -> bool:
    """Validate Hong Kong Identity Card ([A-Z]{1,2}\\d{6}\\(?[0-9A]\\)?)."""
    value = re.sub(r"[\s()]", "", raw).upper()
    m = re.fullmatch(r"([A-Z]{1,2})(\d{6})([0-9A])", value)
    if not m:
        return False
    prefix, body, check_ch = m.groups()
    if len(prefix) == 1:
        vals = [36, ord(prefix[0]) - ord("A") + 10]
    else:
        vals = [ord(prefix[0]) - ord("A") + 10, ord(prefix[1]) - ord("A") + 10]
    vals.extend(int(c) for c in body)
    weights = [9, 8, 7, 6, 5, 4, 3, 2]
    total = sum(v * w for v, w in zip(vals, weights))
    remainder = total % 11
    expected = (11 - remainder) % 11
    expected_ch = "A" if expected == 10 else str(expected)
    return check_ch == expected_ch


_CN_ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
_CN_ID_CHECK = "10X98765432"


def is_valid_cn_id(raw: str) -> bool:
    """Validate 18-digit PRC Resident Identity Card."""
    value = re.sub(r"[\s-]", "", raw).upper()
    if not re.fullmatch(r"\d{17}[\dX]", value):
        return False
    birth_str = value[6:14]
    try:
        dt = datetime.strptime(birth_str, "%Y%m%d")
        if dt.year < 1900 or dt.year > 2035:
            return False
    except ValueError:
        return False
    total = sum(int(d) * w for d, w in zip(value[:17], _CN_ID_WEIGHTS))
    return value[17] == _CN_ID_CHECK[total % 11]


def is_valid_luhn(raw: str) -> bool:
    """Validate 13-19 digit payment card number via Luhn algorithm."""
    digits = re.sub(r"[\s-]", "", raw)
    if not digits.isdigit() or not (13 <= len(digits) <= 19):
        return False
    # Reject trivial repeated/sequential numbers
    if len(set(digits)) <= 1:
        return False
    total = 0
    reverse_digits = digits[::-1]
    for idx, ch in enumerate(reverse_digits):
        n = int(ch)
        if idx % 2 == 1:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0


def is_valid_tw_tax_id(raw: str) -> bool:
    """Validate Taiwan 8-digit Unified Business Number (統一編號)."""
    digits = re.sub(r"\s", "", raw)
    if not re.fullmatch(r"\d{8}", digits):
        return False
    weights = [1, 2, 1, 2, 1, 2, 4, 1]
    total = 0
    for d_ch, w in zip(digits, weights):
        p = int(d_ch) * w
        total += (p // 10) + (p % 10)
    if total % 5 == 0 or total % 10 == 0:
        return True
    if digits[6] == "7" and ((total + 1) % 5 == 0 or (total + 1) % 10 == 0):
        return True
    return False


def is_valid_iban(raw: str) -> bool:
    """Validate IBAN via ISO 13616 mod-97 check."""
    value = re.sub(r"[\s-]", "", raw).upper()
    if not re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]{11,30}", value):
        return False
    rearranged = value[4:] + value[:4]
    expanded = "".join(str(ord(ch) - ord("A") + 10) if ch.isalpha() else ch for ch in rearranged)
    return int(expanded) % 97 == 1


# ---------------------------------------------------------------------------
# Chinese surname & stopword sets for high-precision NAME detection
# ---------------------------------------------------------------------------

_COMMON_SURNAMES = set(
    "陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾游彭詹胡施沈余盧梁趙顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬董唐藍蔣石古紀姚連馮歐程湯黃田康姜汪白鄒尤巫鐘黎涂龔嚴韓袁金童陸夏柳邵"
    "趙錢孫李周吳鄭王馮陳褚衛蔣沈韓楊朱秦尤許何呂施張孔曹嚴華金魏陶姜戚謝鄒喻柏水竇章雲蘇潘葛奚範彭郎魯韋昌馬苗鳳花方俞任袁柳酆鮑史唐費廉岑薛雷賀倪湯滕殷羅畢郝鄔安常樂于時傅皮卞齊康伍餘元卜顧孟平黃和穆蕭尹姚邵湛汪祁毛禹狄米貝明臧計伏成戴談宋茅龐熊紀舒屈項祝董梁杜阮藍閔席季麻強賈路婁危江童顏郭梅盛林刁鍾徐邱駱高夏蔡田樊胡凌霍虞萬支柯昝管盧莫經房裘繆干解應宗丁宣賁鄧鬱單杭洪包諸左石崔吉鈕龔程嵇邢滑裴陸榮翁荀羊於惠甄麴家封芮羿儲靳汲邴糜松井段富巫烏焦巴弓牧隗山谷車侯宓蓬全郗班仰秋仲伊宮寧仇欒暴甘鈄厲戎祖武符劉景詹束龍葉幸司韶郜黎薊薄印宿白懷蒲台從鄂索咸籍賴卓藺屠蒙池喬陰鬱胥能蒼雙聞莘黨翟譚貢勞逄姬申扶堵冉宰酈雍卻璩桑桂濮牛壽通邊扈燕冀郟浦尚農溫別莊晏柴瞿閻充慕連茹習宦艾魚容向古易慎戈廖庚終暨居衡步都耿滿弘匡國文寇廣祿闕東歐殳沃利蔚越夔隆師鞏厙聶晁勾敖融冷訾辛闞那簡饒空曾毋沙乜養鞠須豐巢關蒯相查後荊紅游竺權逯蓋益桓公"
)
_COMPOUND_SURNAMES = {
    "歐陽", "司馬", "上官", "諸葛", "東方", "皇甫", "令狐", "夏侯", "慕容",
    "宇文", "長孫", "司徒", "司空", "端木", "公孫", "張簡", "范姜", "周陳", "陳林",
}

_NAME_STOPWORDS = {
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
    "金鑰", "密鑰", "金額", "金融", "方案", "高雄", "江湖", "高手", "馬上", "馬路",
    "林森", "中山", "中正", "忠孝", "仁愛", "信義", "和平", "民權", "民生", "民族",
    "光復", "建國", "復興", "博愛", "中華", "成功", "大同", "大安", "萬華", "松山",
    "士林", "北投", "內湖", "南港", "文山", "板橋", "三重", "中和", "永和", "新莊",
}

_FIELD_BOUNDARY_WORDS = (
    "身分證", "身份證", "證號", "電話", "手機", "行動", "市話", "地址", "住址",
    "戶籍", "通訊", "電子郵件", "信箱", "Email", "EMAIL", "email", "出生", "生日",
    "性別", "年齡", "帳號", "統編", "統一編號", "卡號", "備註", "職業", "科別",
)

# ---------------------------------------------------------------------------
# Compiled regex patterns
# ---------------------------------------------------------------------------

_RE_TW_ID = re.compile(r"(?<![A-Za-z0-9])([A-Z][1289ABCD](?:\s?\d){8})(?![A-Za-z0-9])")
_RE_HK_ID = re.compile(r"(?<![A-Za-z0-9])([A-Z]{1,2}\d{6}\s*\(?[0-9A]\)?)(?![A-Za-z0-9])")
_RE_CN_ID = re.compile(r"(?<![0-9])([1-8]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx])(?![0-9A-Za-z])")
_RE_PASSPORT_NHI = re.compile(
    r"(?:護照號碼?|Passport\s*(?:No\.?|Number|#)?|健保卡號?|NHI\s*(?:No\.?)?)\s*[:：#\s]?\s*([A-Z0-9]{8,14}|\d{4}\s\d{4}\s\d{4})",
    re.IGNORECASE,
)
_RE_HK_BRN = re.compile(
    r"(?:商業登記證?(?:號碼?)?|BRN|BR\s*No\.?|Business\s*Registration(?:\s*No\.?)?)\s*[:：#]?\s*(\d{8}(?:-\d{3})?)",
    re.IGNORECASE,
)

_RE_TW_MOBILE = re.compile(r"(?<![0-9A-Za-z])((?:\+?886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3})(?![0-9A-Za-z])")
_RE_TW_LANDLINE = re.compile(r"(?<![0-9A-Za-z])((?:\+?886[-\s]?|\(?0[2-8]\d?\)?[-\s]?)\d{3,4}[-\s]?\d{4})(?![0-9A-Za-z])")
_RE_CN_MOBILE = re.compile(r"(?<![0-9A-Za-z])((?:\+?86[-\s]?)?1[3-9]\d[-\s]?\d{4}[-\s]?\d{4})(?![0-9A-Za-z])")
_RE_HK_PHONE = re.compile(r"(?<![0-9A-Za-z])(\+?852[-\s]?[2356789]\d{3}[-\s]?\d{4})(?![0-9A-Za-z])")
_RE_HK_LOCAL_PHONE = re.compile(r"(?<![0-9A-Za-z./\-])([2356789]\d{3}[-\s]\d{4})(?![0-9A-Za-z./\-])")
_RE_PHONE_CONTEXT = re.compile(
    r"(?:電話|手機|行動電話|市話|傳真|聯絡電話|連絡電話|Tel|Telephone|Phone|Mobile|Cell|Fax|WhatsApp)\s*[:：#]?\s*(\+?[\d()\-\s]{7,20}\d)",
    re.IGNORECASE,
)

_RE_EMAIL = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")

_TW_CITIES = (
    r"[台臺]北市|新北市|桃園市|[台臺]中市|[台臺]南市|高雄市|基隆市|"
    r"新竹[市縣]|嘉義[市縣]|苗栗縣|彰化縣|南投縣|雲林縣|屏東縣|宜蘭縣|花蓮縣|[台臺]東縣|澎湖縣|金門縣|連江縣"
)
_RE_TW_ADDRESS = re.compile(
    rf"(?:\d{{3,6}}\s*)?(?:{_TW_CITIES})"
    r"(?:[\u4e00-\u9fff]{1,4}[區鄉鎮市])?"
    r"(?:[\u4e00-\u9fff]{1,4}[村里])?"
    r"(?:[\u4e00-\u9fff0-9零一二三四五六七八九十]+(?:[路街道段巷弄]|大道))+"
    r"(?:[0-9零一二三四五六七八九十]+(?:[-之][0-9]+)?號)?"
    r"(?:[0-9零一二三四五六七八九十]+[樓Ff](?:之[0-9]+)?)?"
    r"(?:[0-9A-Za-z]+室)?"
)
_RE_TW_PARTIAL_ADDR = re.compile(
    r"(?<![\u4e00-\u9fff])(?:[\u4e00-\u9fff]{1,3}[區鄉鎮市])"
    r"[\u4e00-\u9fff0-9零一二三四五六七八九十]+(?:[路街道段]|大道)"
    r"(?:[\u4e00-\u9fff0-9\-之樓室巷弄號]{1,24}[號樓室])"
)
_RE_HK_ADDRESS = re.compile(
    r"(?:香港|九龍|新界)[\u4e00-\u9fffA-Za-z0-9\s,，\-]{2,36}?(?:道|街|路|邨|苑|大廈|中心|廣場|樓|室|座)(?:[\u4e00-\u9fffA-Za-z0-9\s,，\-]{0,20}(?:樓|室|座|室))?"
)
_RE_CN_ADDRESS = re.compile(
    r"(?:[\u4e00-\u9fff]{2,5}(?:省|自治區)|(?:北京市|上海市|天津市|重慶市|重庆市))"
    r"(?:[\u4e00-\u9fff]{1,5}[市州盟])?"
    r"(?:[\u4e00-\u9fff]{1,5}[區区縣县旗])"
    r"[\u4e00-\u9fff0-9\-]{2,30}(?:路|街|道|巷|胡同|弄|村|號|号|樓|楼|室)"
)
_RE_EN_ADDRESS = re.compile(
    r"\b\d{1,6}\s+(?:Queensway|Kingsway|Broadway|Causeway|[A-Za-z0-9.\s]{2,42}\b(?:Street|St|Road|Rd|Avenue|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Parkway|Pkwy|Highway|Hwy|Square|Sq|Terrace|Crescent|Cres|Esplanade|Promenade|Parade|Quay))\b\.?(?:[,\s]+(?:Apt|Suite|Ste|Unit|#)\s*[A-Za-z0-9\-]+)?(?:[,\s]+[A-Za-z\s]{2,24})?(?:[,\s]+[A-Z]{2}\s+\d{5}(?:-\d{4})?)?",
    re.IGNORECASE,
)
_RE_ADDR_CONTEXT = re.compile(
    r"(?:通訊地址|戶籍地址|收件地址|寄送地址|聯絡地址|地址|住址|Address)\s*[:：]\s*([^\n\r;；，。]{5,120})",
    re.IGNORECASE,
)

_NAME_LABELS = (
    r"姓名|名字|收件人|寄件人|申請人|立書人|病人姓名?|患者姓名?|聯絡人|連絡人|"
    r"戶名|持卡人|簽收人|立約人|當事人|員工姓名|客戶姓名|受款人|負責人|"
    r"Full\s*Name|Patient\s*Name|Recipient|Name"
)
_RE_NAME_CONTEXT_CJK = re.compile(
    rf"(?:{_NAME_LABELS})\s*[:：]?\s*([\u4e00-\u9fff]{{2,4}})(?=$|[\s,，。；;、()（）\[\]0-9A-Za-z]|{'|'.join(_FIELD_BOUNDARY_WORDS)})"
)
_RE_NAME_CONTEXT_EN = re.compile(
    # Accepts "Chan Tai Man", "CHAN TAI MAN", "CHAN, Tai Man", "Tai-Man Chan"
    r"(?:Full\s*Name|Patient\s*Name|Member\s*Name|Recipient|Name)\s*[:：]\s*"
    r"([A-Z][A-Za-z'\-]+(?:,?[ \t]+[A-Z][A-Za-z'\-]+){1,3})\b"
)

# ---------------------------------------------------------------------------
# HK / English address abbreviations (RM, HSE, CRT, BLK, FLAT, RD ...)
# ---------------------------------------------------------------------------
_ADDR_STRONG_TOKENS = [
    "RM", "ROOM", "FLAT", "FLT", "UNIT", "SUITE", "HSE", "HOUSE", "CRT", "COURT",
    "RD", "ROAD", "ST", "STREET", "AVE", "AVENUE", "BLK", "BLOCK", "TWR", "TOWER",
    "BLDG", "BUILDING", "EST", "ESTATE", "GDN", "GDNS", "GARDEN", "GARDENS",
    "MANSION", "MANSIONS", "CTR", "CENTRE", "CENTER", "PLAZA", "LANE", "LN",
    "TERR", "TERRACE", "VILLA", "VILLAS", "VILLAGE", "FLOOR", "FL", "PHASE", "PH",
    "PARKWAY", "PKWY", "DRIVE", "DR", "PLACE", "PL", "SQUARE", "SQ", "MTN",
    "QUEENSWAY", "KINGSWAY", "BROADWAY", "CAUSEWAY", "CRESCENT", "ESPLANADE", "PROMENADE",
]
_ADDR_UNIT_TOKENS = {
    "RM", "ROOM", "FLAT", "FLT", "UNIT", "SUITE", "BLK", "BLOCK", "TWR", "TOWER",
    "FL", "FLOOR", "PHASE", "PH", "HSE", "HOUSE",
}
_ADDR_AMBIGUOUS = {"ST", "DR", "LN", "PL", "PH", "FL", "SQ", "MTN", "UNIT", "HOUSE", "COURT", "PLACE", "DRIVE", "FLOOR", "ROOM"}


def _token_alternatives() -> str:
    parts: list[str] = []
    for tok in _ADDR_STRONG_TOKENS:
        parts.append(tok)
        parts.append(tok.capitalize())
    parts.sort(key=len, reverse=True)
    return "|".join(re.escape(p) for p in parts)


# Common HK & TW districts / cities (English & Chinese)
_HK_TW_DISTRICTS_EN = [
    # Hong Kong Island
    "CAUSEWAY BAY", "QUARRY BAY", "SAI WAN HO", "SHAU KEI WAN", "SIU SAI WAN",
    "NORTH POINT", "FORTRESS HILL", "HAPPY VALLEY", "KENNEDY TOWN", "SHEUNG WAN",
    "SAI YING PUN", "POK FU LAM", "MID-LEVELS", "ABERDEEN", "AP LEI CHAU",
    "WONG CHUK HANG", "REPULSE BAY", "CHAI WAN", "TAI HANG", "TIN HAU",
    "ADMIRALTY", "WAN CHAI", "TAI KOO", "THE PEAK", "CENTRAL", "STANLEY", "SHEK O",
    # Kowloon
    "TSIM SHA TSUI", "PRINCE EDWARD", "SHAM SHUI PO", "CHEUNG SHA WAN", "LAI CHI KOK",
    "SHEK KIP MEI", "KOWLOON TONG", "KOWLOON CITY", "KOWLOON BAY", "SAN PO KONG",
    "WONG TAI SIN", "DIAMOND HILL", "NGAR TAU KOK", "NGAU TAU KOK", "SAU MAU PING",
    "TSZ WAN SHAN", "TO KWA WAN", "HO MAN TIN", "YAU MA TEI", "LEI YUE MUN",
    "MONG KOK", "HUNG HOM", "CHOI HUNG", "KWUN TONG", "LAM TIN", "YAU TONG",
    "MEI FOO", "WHAMPOA", "LOK FU", "KAI TAK", "JORDAN", "TST",
    # New Territories & Islands
    "NEW TERRITORIES", "TSEUNG KWAN O", "CLEAR WATER BAY", "DISCOVERY BAY",
    "TIN SHUI WAI", "MA ON SHAN", "CHEUNG CHAU", "LAMMA ISLAND", "TUNG CHUNG",
    "LOHAS PARK", "SHEUNG SHUI", "KWAI CHUNG", "KWAI FONG", "KWAI HING",
    "TSUEN WAN", "TUEN MUN", "YUEN LONG", "SHA TIN", "SHATIN", "TAI WAI",
    "FO TAN", "TAI PO", "FANLING", "TSING YI", "HANG HAU", "PO LAM",
    "SAI KUNG", "LANTAU", "TKO",
    # Taiwan cities / counties / common districts
    "NEW TAIPEI", "KAOHSIUNG", "TAICHUNG", "TAOYUAN", "HSINCHU", "KEELUNG",
    "CHANGHUA", "PINGTUNG", "HUALIEN", "TAITUNG", "CHIAYI", "MIAOLI",
    "NANTOU", "YUNLIN", "TAINAN", "TAIPEI", "YILAN", "PENGHU", "KINMEN", "MATSU",
    "ZHONGZHENG", "ZHONGSHAN", "XINZHUANG", "SANCHONG", "SONGSHAN", "NANGANG",
    "WENSHAN", "BANQIAO", "ZHONGHE", "XINDIAN", "TUCHENG", "TAMSUI", "DANSHUI",
    "ZUOYING", "QIANZHEN", "XINYI", "DA'AN", "DAAN", "NEIHU", "SHILIN",
    "BEITOU", "WANHUA", "DATONG", "YONGHE", "LUZHOU", "XIZHI", "LINKOU",
    "ZHONGLI", "XITUN", "BEITUN", "NANTUN", "LINGYA", "SANMIN",
]
_HK_TW_DISTRICTS_EN.sort(key=len, reverse=True)
_DISTRICTS_EN_ALT = "|".join(re.escape(d).replace(r"\ ", r"\s+") for d in _HK_TW_DISTRICTS_EN)

_HK_TW_DISTRICTS_ZH = [
    # Hong Kong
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
    # Taiwan
    "信義區", "大安區", "中山區", "中正區", "松山區", "內湖區", "士林區",
    "北投區", "萬華區", "南港區", "文山區", "大同區",
    "台北", "臺北", "新北", "桃園", "台中", "臺中", "台南", "臺南",
    "高雄", "基隆", "新竹", "苗栗", "彰化", "南投", "雲林", "嘉義",
    "屏東", "宜蘭", "花蓮", "台東", "臺東", "澎湖", "金門", "馬祖",
    "板橋", "中和", "永和", "新莊", "三重", "新店", "土城", "蘆洲",
    "汐止", "淡水", "林口", "中壢", "西屯", "北屯", "南屯", "左營",
    "苓雅", "前鎮", "三民",
]
_HK_TW_DISTRICTS_ZH.sort(key=len, reverse=True)
_DISTRICTS_ZH_ALT = "|".join(re.escape(d) for d in _HK_TW_DISTRICTS_ZH)

_REGION_CORE_ALT = r"(?:HONG\s*KONG|H\.K\.|HK|KOWLOON|KLN|NEW\s*TERRITORIES|N\.T\.|NT|MACAU|MACAO|TAIWAN|ROC|TW)"

_RE_ADDR_TOKEN = re.compile(
    rf"(?<![A-Za-z0-9])(?:{_token_alternatives()}|G/F|\d{{1,3}}\s?/\s?F)(?![A-Za-z])\.?"
)
_RE_ADDR_REGION_TAIL = re.compile(
    rf"(?:[ \t,\n]+(?:{_DISTRICTS_EN_ALT}|{_REGION_CORE_ALT}))+(?![A-Za-z])",
    re.IGNORECASE,
)
_RE_ADDR_NEXT_UNIT = re.compile(r"[ \t]*[A-Za-z0-9][A-Za-z0-9\-/]{0,5}\b")
_RE_ADDR_GAP_OK = re.compile(r"^[A-Za-z0-9 ,./\-&'()#:\n]*$")
_RE_BLANK_LINE = re.compile(r"\n[ \t]*\n")
_HK_REGION_WORDS = re.compile(
    rf"(?<![A-Za-z])(?:{_DISTRICTS_EN_ALT}|{_REGION_CORE_ALT})(?![A-Za-z])|(?:{_DISTRICTS_ZH_ALT})",
    re.IGNORECASE,
)
# Standalone line containing a known HK/TW district paired with a region suffix (e.g. "LAM TIN KLN", "XINYI, TAIPEI")
_RE_DISTRICT_REGION_LINE = re.compile(
    rf"(?<![A-Za-z])(?:{_DISTRICTS_EN_ALT})[ \t,]+(?:{_REGION_CORE_ALT}|TAIPEI|NEW\s+TAIPEI|TAICHUNG|TAINAN|KAOHSIUNG|TAOYUAN|HSINCHU|KEELUNG)(?![A-Za-z])\.?",
    re.IGNORECASE,
)
_RE_ADDR_CONTINUATION_TOKEN = re.compile(
    rf"(?<![A-Za-z0-9])(?:{_token_alternatives()}|G/F|\d{{1,3}}\s?/\s?F)(?![A-Za-z])\.?",
    re.IGNORECASE,
)


def looks_like_address_continuation(text: str) -> bool:
    """Return True if an OCR/PDF line looks like a continuation of a multi-line HK/TW address."""
    s = (text or "").strip()
    if len(s) < 2 or len(s) > 90:
        return False
    if _RE_ADDR_CONTINUATION_TOKEN.search(s):
        return True
    if _HK_REGION_WORDS.search(s):
        return True
    return False


def detect_en_abbrev_addresses(text: str) -> list[tuple[int, int]]:
    """Find HK/English abbreviated addresses such as 'RM 1203, 12/F, WING HING HSE, 88 NATHAN RD, KLN'."""
    results: list[tuple[int, int]] = []
    tokens = list(_RE_ADDR_TOKEN.finditer(text))
    if tokens:
        clusters: list[list[re.Match]] = [[tokens[0]]]
        for prev, cur in zip(tokens, tokens[1:]):
            gap = text[prev.end():cur.start()]
            if len(gap) <= 45 and _RE_ADDR_GAP_OK.match(gap) and not _RE_BLANK_LINE.search(gap):
                clusters[-1].append(cur)
            else:
                clusters.append([cur])

        for cl in clusters:
            first, last = cl[0], cl[-1]

            # Start: beginning of the first token's segment (after previous comma/newline/colon)
            look_back = text[max(0, first.start() - 30):first.start()]
            cut = max(look_back.rfind(","), look_back.rfind("\n"), look_back.rfind(":"), look_back.rfind("："), look_back.rfind("，"))
            seg_start = first.start() - len(look_back) + (cut + 1) if cut >= 0 else first.start() - len(look_back)
            # Only keep the leading segment if it looks like address words (upper-case / digits)
            lead = text[seg_start:first.start()]
            if not re.fullmatch(r"[\sA-Z0-9\-/&'.]*", lead):
                seg_start = first.start()
            while seg_start < first.start() and text[seg_start].isspace():
                seg_start += 1

            end = last.end()
            if last.group(0).rstrip(".").upper() in _ADDR_UNIT_TOKENS:
                nxt = _RE_ADDR_NEXT_UNIT.match(text, end)
                if nxt:
                    end = nxt.end()
            tail = _RE_ADDR_REGION_TAIL.match(text, end)
            if tail:
                end = tail.end()
            # Trim trailing separators
            while end > seg_start and text[end - 1] in " ,.:;\n\r\t":
                end -= 1

            span_text = text[seg_start:end]
            has_digit = bool(re.search(r"\d", span_text))
            has_region = bool(_HK_REGION_WORDS.search(span_text))
            n = len(cl)
            first_tok = first.group(0).rstrip(".")
            single_ok = (
                n == 1
                and has_digit
                and first_tok.isupper()
                and first_tok not in _ADDR_AMBIGUOUS
            )
            single_street_ok = (
                n == 1
                and has_digit
                and first_tok.upper() in {"ST", "DR", "PL", "LN", "FL", "FLOOR", "ROOM", "COURT", "HOUSE", "UNIT"}
                and first_tok.isupper()
                and len(span_text) >= 8
            )
            # Single token paired with a HK/TW district/region (e.g. "TAK WAH HOUSE, LAM TIN KLN" or "XINYI RD, TAIPEI")
            single_region_ok = n == 1 and has_region and first_tok.isupper() and len(span_text) >= 10
            valid = (
                (n >= 2 and (has_digit or has_region))
                or n >= 3
                or single_ok
                or single_street_ok
                or single_region_ok
            )
            if valid and end - seg_start >= 4:
                results.append((seg_start, end))

    # Standalone "DISTRICT REGION" lines (e.g. "LAM TIN KLN", "KWUN TONG, KOWLOON", "XINYI, TAIPEI")
    for m in _RE_DISTRICT_REGION_LINE.finditer(text):
        s, e = m.start(), m.end()
        while e > s and text[e - 1] in " ,.:;\t":
            e -= 1
        if e - s >= 6 and not any(s >= rs and e <= re_ for rs, re_ in results):
            results.append((s, e))

    return results

_RE_SALUTATION = re.compile(
    r"(?<![\u4e00-\u9fff])([\u4e00-\u9fff]{2,4})(?=先生|小姐|女士|醫師|醫生|律師|老師|教授|經理|主任|院長)"
)

_RE_CARD_CANDIDATE = re.compile(r"(?<![0-9A-Za-z])((?:\d{4}[-\s]?){3}\d{1,7}|\d{13,19})(?![0-9A-Za-z])")
_ACCT_DASH = r"[-\u2010-\u2015\u2212\uff0d]"
_RE_BANK_CONTEXT = re.compile(
    r"(?:銀行帳號|匯款帳號|轉帳帳號|轉帳代號|存簿帳號|帳戶號碼?|帳號|戶號|"
    r"戶口(?:號碼)?|儲蓄(?:戶口)?|支票戶口|綜合理財(?:戶口)?|客戶號碼|局號|"
    r"A/C(?:\s*No\.?)?|(?:Savings?|Current)\s*(?:Account|A/C)|"
    r"Customer\s*(?:No\.?|Number|ID)|Account\s*(?:No\.?|Number)?)"
    rf"\s*[:：#]?\s*(\d[\d\-\u2010-\u2015\u2212\uff0d\s]{{7,20}}\d)",
    re.IGNORECASE,
)
# Standalone structural HK & TW bank account numbers (no context keyword required):
# - HK BOCHK:           012-xxx-x-xxxxxx-x   (3-3-1-6-1, 14 digits)
# - HK HSBC/Hang Seng:  588-xxxxxx-xxx       (3-6-3, 12 digits)
# - HK Std Chartered:   562-x-xxxxxx-x       (3-1-6-1, 11 digits)
# - HK BEA/other:       015-xx-xxxxxx-x      (3-2-5/6-1, 11-12 digits)
# - HK DBS:             x-xxxxxxxxxx-x       (1-10-1, 12 digits)
# - HK livi bank:       xxx-xxx-x-xxxxxxxx   (3-3-1-8, 15 digits)
# - HK Mox Bank:        xxx-xxxxxxxxxxx      (3-11, 14 digits)
# - HK ZA Bank:         xxxxxxxxx-xxx        (9-3, 12 digits)
# - Firstrade:          xxx-xxxxx-xx         (3-5-2, 10 digits)
# - TW Chunghwa Post:   xxxxxxx-xxxxxxx      (7-7, 14 digits) or xxxxxx-x xxxxxx-x
# - TW bank code+acct:  (004|...|700|822)-xxxxxxxxxx.. (3-digit TW bank code + 10-14 digits)
_TW_BANK_CODES = (
    "004|005|006|007|008|009|011|012|013|016|017|021|048|050|052|053|081|103|"
    "700|803|805|806|807|808|809|810|812|816|822"
)
_RE_HK_TW_BANK_STRUCTURED = re.compile(
    rf"(?<![0-9A-Za-z\-\u2010-\u2015\u2212\uff0d])("
    rf"\d{{3}}{_ACCT_DASH}\d{{3}}{_ACCT_DASH}\d{_ACCT_DASH}\d{{8}}|"
    rf"\d{{3}}{_ACCT_DASH}\d{{3}}{_ACCT_DASH}\d{_ACCT_DASH}\d{{6}}{_ACCT_DASH}\d|"
    rf"\d{{3}}{_ACCT_DASH}\d{{6}}{_ACCT_DASH}\d{{3}}|"
    rf"\d{{3}}{_ACCT_DASH}\d{_ACCT_DASH}\d{{6}}{_ACCT_DASH}\d|"
    rf"\d{{3}}{_ACCT_DASH}\d{{2}}{_ACCT_DASH}\d{{5,6}}{_ACCT_DASH}\d|"
    rf"\d{{3}}{_ACCT_DASH}\d{{5}}{_ACCT_DASH}\d{{2}}|"
    rf"\d{_ACCT_DASH}\d{{10}}{_ACCT_DASH}\d|"
    rf"\d{{3}}{_ACCT_DASH}\d{{11}}|"
    rf"\d{{9}}{_ACCT_DASH}\d{{3}}|"
    rf"\d{{7}}{_ACCT_DASH}\d{{7}}|"
    rf"\d{{6}}{_ACCT_DASH}\d[ \t]+\d{{6}}{_ACCT_DASH}\d|"
    rf"(?:{_TW_BANK_CODES}){_ACCT_DASH}\d{{10,14}}"
    rf")(?![0-9A-Za-z\-\u2010-\u2015\u2212\uff0d])"
)
_RE_IBKR_ACCOUNT = re.compile(r"(?<![A-Za-z0-9])(U\d{7,8}|DU\d{6,8})(?![A-Za-z0-9])")
_RE_BROKER_CONTEXT = re.compile(
    r"(?:牛牛號|Moomoo\s*ID|富途(?:賬號|帳號|帳戶號碼?)|"
    r"證券(?:賬號|帳號|帳戶號碼?|戶口)|交易(?:賬號|帳號|帳戶)|"
    r"Broker(?:age)?\s*(?:Account|ID|No\.?))"
    r"\s*[:：#]?\s*(\d[\d\-\u2010-\u2015\u2212\uff0d\s]{4,18}\d)",
    re.IGNORECASE,
)
_RE_TAX_ID_CONTEXT = re.compile(
    r"(?:統一編號|統編|Tax\s*ID)\s*[:：#]?\s*(\d{8})\b",
    re.IGNORECASE,
)
_RE_FPS_CONTEXT = re.compile(
    r"(?:FPS(?:\s*ID)?|轉數快(?:識別碼)?)\s*[:：#]?\s*([A-Za-z0-9._%+\-@]{6,40})",
    re.IGNORECASE,
)
_RE_IBAN = re.compile(r"(?<![A-Za-z0-9])([A-Z]{2}\d{2}[A-Z0-9]{11,30})(?![A-Za-z0-9])")
_RE_SWIFT_CONTEXT = re.compile(
    r"(?:SWIFT(?:\s*Code)?|BIC)\s*[:：#]?\s*([A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b",
    re.IGNORECASE,
)
_ORG_STOPWORDS = {
    "本公司", "該公司", "貴公司", "此公司", "母公司", "子公司", "這家公司", "某公司",
    "有限公司", "股份有限公司", "集團", "集團有限公司", "控股集團",
}
_RE_ORG_CJK = re.compile(
    r"(?<![\u4e00-\u9fff])([\u4e00-\u9fffA-Za-z0-9&（）()]{2,20}(?:股份有限公司|有限公司|控股集團|集團有限公司|集團))"
)
_RE_ORG_EN = re.compile(
    r"(?<![A-Za-z])([A-Z][A-Za-z0-9&.'\-]*(?:[ \t]+[A-Z][A-Za-z0-9&.'\-]*){0,4}[ \t]+(?:Limited|Ltd\.?|Inc\.?|Corp\.?|Corporation|LLC|LLP|Holdings|Group))(?!\w)"
)

_SECRET_PATTERNS: list[tuple[re.Pattern[str], float, str]] = [
    (re.compile(r"\bsk-(?:proj-|ant-)?[A-Za-z0-9_\-]{20,}\b"), 0.99, "regex"),
    (re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b"), 0.99, "regex"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"), 0.99, "regex"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{30,}\b"), 0.99, "regex"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), 0.99, "regex"),
    (re.compile(r"\bxox[baprs]-[0-9A-Za-z\-]{10,}\b"), 0.99, "regex"),
    (re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b"), 0.98, "regex"),
    (re.compile(r"\bBearer\s+([A-Za-z0-9._\-]{20,})\b"), 0.95, "regex"),
    (
        re.compile(
            r"(?:API_?KEY|SECRET_?KEY|ACCESS_?TOKEN|AUTH_?TOKEN|PASSWORD|PASSWD|PRIVATE_?KEY)\s*[:=]\s*['\"]?([^\s'\"\n\r]{6,})['\"]?",
            re.IGNORECASE,
        ),
        0.95,
        "context",
    ),
]
_RE_IPV4 = re.compile(r"(?<![0-9A-Za-z.])((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})(?![0-9.])")

_RE_BIRTHDATE_CONTEXT = re.compile(
    r"(?:出生日期|出生年月日|出生|生日|DOB|Date\s*of\s*Birth|Birth(?:day|date)?)\s*[:：]?\s*"
    r"((?:民國\s*)?\d{2,4}\s*[/\-年.]\s*\d{1,2}\s*[/\-月.]\s*\d{1,2}\s*日?)",
    re.IGNORECASE,
)


def _looks_like_chinese_name(candidate: str) -> bool:
    if not candidate or not re.fullmatch(r"[\u4e00-\u9fff]{2,4}", candidate):
        return False
    if candidate in _NAME_STOPWORDS:
        return False
    for sw in _NAME_STOPWORDS:
        if len(sw) >= 2 and sw in candidate:
            return False
    if len(candidate) >= 3 and candidate[:2] in _COMPOUND_SURNAMES:
        return True
    if candidate[0] in _COMMON_SURNAMES and len(candidate) in (2, 3):
        return True
    return False


_CATEGORY_PRIORITY: dict[str, int] = {
    PIICategory.CUSTOM.value: 100,
    PIICategory.SECRET.value: 95,
    PIICategory.ID_NUMBER.value: 92,
    PIICategory.EMAIL.value: 90,
    PIICategory.FINANCIAL.value: 88,
    PIICategory.PHONE.value: 85,
    PIICategory.ADDRESS.value: 82,
    PIICategory.BIRTHDATE.value: 78,
    PIICategory.ORG.value: 76,
    PIICategory.NAME.value: 72,
}


def _resolve_overlaps(spans: list[TextSpan]) -> list[TextSpan]:
    """Resolve overlapping spans by keeping higher priority, higher confidence, and longer spans."""
    if not spans:
        return []
    ordered = sorted(
        spans,
        key=lambda s: (
            _CATEGORY_PRIORITY.get(s.category, 50),
            round(s.confidence, 3),
            s.end - s.start,
        ),
        reverse=True,
    )
    kept: list[TextSpan] = []
    for cand in ordered:
        if cand.start >= cand.end:
            continue
        overlaps = any(not (cand.end <= k.start or cand.start >= k.end) for k in kept)
        if not overlaps:
            kept.append(cand)
    kept.sort(key=lambda s: s.start)
    return kept


def parse_custom_keyword_rules(
    raw_text: str | None = None,
    custom_keywords: list[str] | None = None,
    custom_rules: list[dict | object] | None = None,
    case_sensitive: bool = False,
) -> list[dict]:
    """Normalize pasted text, CSV/TXT lines, legacy keyword lists, and rule dicts into sorted rules.

    Each returned rule is ``{"keyword": str, "replacement": str | None, "group": str}``.
    Sorted longest keyword first so more specific terms match before shorter substrings.
    """
    import csv
    import io

    collected: list[dict] = []

    def _add(kw: str, repl: str | None = None, group: str = "") -> None:
        k = (kw or "").strip()
        if not k:
            return
        r = (repl or "").strip() or None
        g = (group or "").strip()
        collected.append({"keyword": k, "replacement": r, "group": g})

    def _parse_single_token(token: str) -> None:
        t = token.strip()
        if not t:
            return
        m = re.match(r"^(.+?)\s*(?:=>|->|：)\s*(.+)$", t)
        if m:
            _add(m.group(1), m.group(2))
        else:
            _add(t, None)

    def _parse_raw_block(text: str) -> None:
        if not text or not text.strip():
            return
        for idx, raw_line in enumerate(text.splitlines()):
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            # Arrow or fullwidth colon mapping line (takes priority over CSV splitting)
            if "=>" in line or "->" in line or "：" in line:
                m = re.match(r"^(.+?)\s*(?:=>|->|：)\s*(.*)$", line)
                if m:
                    _add(m.group(1), m.group(2) or None)
                    continue
            # CSV two-column line (e.g. `keyword,replacement` or `"A, B",alias`)
            if "," in line and "，" not in line and "、" not in line and ";" not in line and "；" not in line:
                try:
                    row = next(csv.reader(io.StringIO(line)))
                except Exception:
                    row = [line]
                if len(row) == 2:
                    c0, c1 = row[0].strip(), row[1].strip()
                    if idx == 0 and c0.lower() in {"keyword", "term", "關鍵字", "原始詞"} and c1.lower() in {
                        "replacement",
                        "placeholder",
                        "alias",
                        "代號",
                        "替換代號",
                        "替換詞",
                    }:
                        continue
                    _add(c0, c1 or None)
                    continue
                if len(row) == 3:
                    c0, c1, c2 = row[0].strip(), row[1].strip(), row[2].strip()
                    if idx == 0 and c0.lower() in {"keyword", "term", "關鍵字", "原始詞"}:
                        continue
                    _add(c0, c1 or None, c2)
                    continue
            # Plain list separated by commas/semicolons
            for part in re.split(r"[,，、;；]+", line):
                _parse_single_token(part)

    if raw_text:
        _parse_raw_block(raw_text)

    if custom_keywords:
        for item in custom_keywords:
            if item is not None:
                _parse_single_token(str(item))

    if custom_rules:
        for rule in custom_rules:
            if isinstance(rule, dict):
                _add(str(rule.get("keyword", "")), rule.get("replacement"), str(rule.get("group", "")))
            else:
                _add(
                    str(getattr(rule, "keyword", "")),
                    getattr(rule, "replacement", None),
                    str(getattr(rule, "group", "")),
                )

    # Deduplicate (keep latest replacement when same key appears again)
    dedup: dict[str, dict] = {}
    for item in collected:
        norm_key = item["keyword"] if case_sensitive else item["keyword"].lower()
        existing = dedup.get(norm_key)
        if existing is None:
            dedup[norm_key] = item
        else:
            if item["replacement"]:
                existing["replacement"] = item["replacement"]
            if item["group"]:
                existing["group"] = item["group"]

    result = list(dedup.values())
    result.sort(key=lambda r: len(r["keyword"]), reverse=True)
    return result


class PIIDetector:
    """Detects PII entities in Chinese/English text and performs reversible placeholder redaction."""

    def detect_text(
        self,
        text: str,
        categories: set[str] | None = None,
        custom_keywords: list[str] | None = None,
        custom_rules: list[dict | object] | None = None,
        case_sensitive: bool = False,
        manual_only: bool = False,
    ) -> list[TextSpan]:
        if not text:
            return []

        if manual_only:
            enabled = {PIICategory.CUSTOM.value}
        else:
            enabled = categories if categories is not None else {
                c_id for c_id, meta in CATEGORY_LOOKUP.items() if "text" in meta["applies_to"]
            }
        spans: list[TextSpan] = []

        # 1. Custom keywords & mapped rules (highest priority, longest first)
        if PIICategory.CUSTOM.value in enabled and (custom_keywords or custom_rules):
            rules = parse_custom_keyword_rules(
                custom_keywords=custom_keywords,
                custom_rules=custom_rules,
                case_sensitive=case_sensitive,
            )
            flags = 0 if case_sensitive else re.IGNORECASE
            for rule in rules:
                kw_clean = rule["keyword"]
                for m in re.finditer(re.escape(kw_clean), text, flags):
                    spans.append(
                        TextSpan(
                            start=m.start(),
                            end=m.end(),
                            category=PIICategory.CUSTOM.value,
                            text=m.group(0),
                            confidence=1.0,
                            source="custom",
                        )
                    )

        # 2. Secrets & IPs
        if PIICategory.SECRET.value in enabled:
            for pattern, conf, src in _SECRET_PATTERNS:
                for m in pattern.finditer(text):
                    grp = 1 if m.lastindex and m.lastindex >= 1 else 0
                    spans.append(
                        TextSpan(
                            start=m.start(grp),
                            end=m.end(grp),
                            category=PIICategory.SECRET.value,
                            text=m.group(grp),
                            confidence=conf,
                            source=src,
                        )
                    )
            for m in _RE_IPV4.finditer(text):
                ip_val = m.group(1)
                if ip_val in {"127.0.0.1", "0.0.0.0", "255.255.255.255"}:
                    continue
                prefix = text[max(0, m.start(1) - 3):m.start(1)].lower()
                suffix = text[m.end(1):min(len(text), m.end(1) + 6)].lower()
                if (
                    prefix.endswith("v")
                    or prefix.endswith("v.")
                    or re.search(r"[a-z0-9_][\-_]$", prefix)
                    or re.match(r"^(?:[\-_](?:cp|py)\d|\.(?:whl|tar|zip|gz))", suffix)
                ):
                    continue
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.SECRET.value,
                        text=ip_val,
                        confidence=0.88,
                        source="regex",
                    )
                )

        # 3. Email
        if PIICategory.EMAIL.value in enabled:
            for m in _RE_EMAIL.finditer(text):
                spans.append(
                    TextSpan(
                        start=m.start(),
                        end=m.end(),
                        category=PIICategory.EMAIL.value,
                        text=m.group(0),
                        confidence=0.98,
                        source="regex",
                    )
                )

        # 4. ID Numbers (TW/ARC, HK, CN, Passport/NHI)
        if PIICategory.ID_NUMBER.value in enabled:
            for m in _RE_TW_ID.finditer(text):
                val = m.group(1)
                if is_valid_tw_id(val):
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.end(1),
                            category=PIICategory.ID_NUMBER.value,
                            text=val,
                            confidence=0.99,
                            source="checksum",
                        )
                    )
            for m in _RE_HK_ID.finditer(text):
                val = m.group(1)
                if is_valid_hk_id(val):
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.end(1),
                            category=PIICategory.ID_NUMBER.value,
                            text=val,
                            confidence=0.99,
                            source="checksum",
                        )
                    )
            for m in _RE_CN_ID.finditer(text):
                val = m.group(1)
                if is_valid_cn_id(val):
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.end(1),
                            category=PIICategory.ID_NUMBER.value,
                            text=val,
                            confidence=0.99,
                            source="checksum",
                        )
                    )
            for m in _RE_PASSPORT_NHI.finditer(text):
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.ID_NUMBER.value,
                        text=m.group(1),
                        confidence=0.90,
                        source="context",
                    )
                )
            for m in _RE_HK_BRN.finditer(text):
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.ID_NUMBER.value,
                        text=m.group(1),
                        confidence=0.92,
                        source="context",
                    )
                )

        # 5. Financial (Luhn cards, context bank accounts, context TW tax ID)
        if PIICategory.FINANCIAL.value in enabled:
            for m in _RE_CARD_CANDIDATE.finditer(text):
                val = m.group(1)
                if is_valid_luhn(val):
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.end(1),
                            category=PIICategory.FINANCIAL.value,
                            text=val,
                            confidence=0.97,
                            source="checksum",
                        )
                    )
            for m in _RE_BANK_CONTEXT.finditer(text):
                val = m.group(1).strip()
                digits_only = re.sub(r"\D", "", val)
                if 8 <= len(digits_only) <= 20:
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.start(1) + len(val),
                            category=PIICategory.FINANCIAL.value,
                            text=val,
                            confidence=0.92,
                            source="context",
                        )
                    )
            for m in _RE_HK_TW_BANK_STRUCTURED.finditer(text):
                val = m.group(1)
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.FINANCIAL.value,
                        text=val,
                        confidence=0.93,
                        source="regex",
                    )
                )
            for m in _RE_IBKR_ACCOUNT.finditer(text):
                val = m.group(1)
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.FINANCIAL.value,
                        text=val,
                        confidence=0.94,
                        source="regex",
                    )
                )
            for m in _RE_BROKER_CONTEXT.finditer(text):
                val = m.group(1).strip()
                digits_only = re.sub(r"\D", "", val)
                if 6 <= len(digits_only) <= 20:
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.start(1) + len(val),
                            category=PIICategory.FINANCIAL.value,
                            text=val,
                            confidence=0.92,
                            source="context",
                        )
                    )
            for m in _RE_TAX_ID_CONTEXT.finditer(text):
                val = m.group(1)
                if is_valid_tw_tax_id(val):
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.end(1),
                            category=PIICategory.FINANCIAL.value,
                            text=val,
                            confidence=0.95,
                            source="checksum",
                        )
                    )
            for m in _RE_FPS_CONTEXT.finditer(text):
                val = m.group(1).strip()
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.start(1) + len(val),
                        category=PIICategory.FINANCIAL.value,
                        text=val,
                        confidence=0.91,
                        source="context",
                    )
                )
            for m in _RE_IBAN.finditer(text):
                val = m.group(1)
                if is_valid_iban(val):
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.end(1),
                            category=PIICategory.FINANCIAL.value,
                            text=val,
                            confidence=0.97,
                            source="checksum",
                        )
                    )
            for m in _RE_SWIFT_CONTEXT.finditer(text):
                val = m.group(1)
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.FINANCIAL.value,
                        text=val,
                        confidence=0.90,
                        source="context",
                    )
                )

        # 6. Phone numbers
        if PIICategory.PHONE.value in enabled:
            for pat, conf, src in [
                (_RE_TW_MOBILE, 0.96, "regex"),
                (_RE_HK_PHONE, 0.94, "regex"),
                (_RE_HK_LOCAL_PHONE, 0.87, "regex"),
                (_RE_CN_MOBILE, 0.93, "regex"),
                (_RE_TW_LANDLINE, 0.90, "regex"),
                (_RE_PHONE_CONTEXT, 0.91, "context"),
            ]:
                for m in pat.finditer(text):
                    val = m.group(1).strip()
                    digits_only = re.sub(r"\D", "", val)
                    if len(digits_only) < 7 or len(digits_only) > 15:
                        continue
                    # Avoid matching valid CN 18-digit ID substring
                    if pat is _RE_PHONE_CONTEXT or len(digits_only) <= 13:
                        spans.append(
                            TextSpan(
                                start=m.start(1),
                                end=m.start(1) + len(val),
                                category=PIICategory.PHONE.value,
                                text=val,
                                confidence=conf,
                                source=src,
                            )
                        )

        # 7. Addresses
        if PIICategory.ADDRESS.value in enabled:
            for pat, conf, src in [
                (_RE_TW_ADDRESS, 0.95, "regex"),
                (_RE_CN_ADDRESS, 0.93, "regex"),
                (_RE_HK_ADDRESS, 0.91, "regex"),
                (_RE_EN_ADDRESS, 0.90, "regex"),
                (_RE_TW_PARTIAL_ADDR, 0.87, "regex"),
            ]:
                for m in pat.finditer(text):
                    val = m.group(0).strip()
                    if len(val) >= 6:
                        spans.append(
                            TextSpan(
                                start=m.start(),
                                end=m.start() + len(val),
                                category=PIICategory.ADDRESS.value,
                                text=val,
                                confidence=conf,
                                source=src,
                            )
                        )
            for a_start, a_end in detect_en_abbrev_addresses(text):
                spans.append(
                    TextSpan(
                        start=a_start,
                        end=a_end,
                        category=PIICategory.ADDRESS.value,
                        text=text[a_start:a_end],
                        confidence=0.90,
                        source="regex_abbrev",
                    )
                )
            for m in _RE_ADDR_CONTEXT.finditer(text):
                val = m.group(1).strip()
                # Trim at common trailing field labels
                for bw in _FIELD_BOUNDARY_WORDS:
                    idx = val.find(bw)
                    if idx > 2:
                        val = val[:idx].strip()
                if len(val) >= 5:
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.start(1) + len(val),
                            category=PIICategory.ADDRESS.value,
                            text=val,
                            confidence=0.89,
                            source="context",
                        )
                    )

        # 8. Birthdate (context-required to avoid false positives on invoice/log dates)
        if PIICategory.BIRTHDATE.value in enabled:
            for m in _RE_BIRTHDATE_CONTEXT.finditer(text):
                val = m.group(1).strip()
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.start(1) + len(val),
                        category=PIICategory.BIRTHDATE.value,
                        text=val,
                        confidence=0.92,
                        source="context",
                    )
                )

        # 9. Names (Layer 1: Context labels, Layer 2: Salutations, Layer 3: jieba nr + surname filter)
        if PIICategory.NAME.value in enabled:
            for m in _RE_NAME_CONTEXT_CJK.finditer(text):
                val = m.group(1).strip()
                if val not in _NAME_STOPWORDS and len(val) >= 2:
                    spans.append(
                        TextSpan(
                            start=m.start(1),
                            end=m.end(1),
                            category=PIICategory.NAME.value,
                            text=val,
                            confidence=0.94,
                            source="context",
                        )
                    )
            for m in _RE_NAME_CONTEXT_EN.finditer(text):
                val = m.group(1).strip()
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.NAME.value,
                        text=val,
                        confidence=0.92,
                        source="context",
                    )
                )
            for m in _RE_SALUTATION.finditer(text):
                cand = m.group(1)
                # Try shortest valid suffix of length 2 or 3 matching common Chinese surname
                matched_name: tuple[int, str] | None = None
                for length in (3, 2):
                    if len(cand) >= length:
                        sub = cand[-length:]
                        if _looks_like_chinese_name(sub):
                            matched_name = (m.end(1) - length, sub)
                            break
                if matched_name is not None:
                    start_idx, name_val = matched_name
                    spans.append(
                        TextSpan(
                            start=start_idx,
                            end=start_idx + len(name_val),
                            category=PIICategory.NAME.value,
                            text=name_val,
                            confidence=0.88,
                            source="salutation",
                        )
                    )

            if _JIEBA_AVAILABLE and pseg is not None:
                try:
                    offset = 0
                    for word, flag in pseg.cut(text):
                        w_len = len(word)
                        if flag == "nr" and _looks_like_chinese_name(word):
                            spans.append(
                                TextSpan(
                                    start=offset,
                                    end=offset + w_len,
                                    category=PIICategory.NAME.value,
                                    text=word,
                                    confidence=0.78,
                                    source="ner",
                                )
                            )
                        offset += w_len
                except Exception:
                    pass

        # 10. Organizations / Companies (ORG)
        if PIICategory.ORG.value in enabled:
            for m in _RE_ORG_CJK.finditer(text):
                val = m.group(1).strip()
                if val in _ORG_STOPWORDS or len(val) < 4:
                    continue
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.ORG.value,
                        text=val,
                        confidence=0.86,
                        source="regex",
                    )
                )
            for m in _RE_ORG_EN.finditer(text):
                val = m.group(1).strip()
                if len(val) < 5:
                    continue
                spans.append(
                    TextSpan(
                        start=m.start(1),
                        end=m.end(1),
                        category=PIICategory.ORG.value,
                        text=val,
                        confidence=0.84,
                        source="regex",
                    )
                )

        return _resolve_overlaps(spans)

    def redact_text(
        self,
        text: str,
        categories: set[str] | None = None,
        custom_keywords: list[str] | None = None,
        custom_rules: list[dict | object] | None = None,
        excluded_originals: set[str] | None = None,
        lang: str = "zh",
        case_sensitive: bool = False,
        manual_only: bool = False,
        existing_mappings: list[dict] | None = None,
    ) -> tuple[str, list[dict]]:
        """Replace detected PII with deterministic placeholders and return mapping list."""
        spans = self.detect_text(
            text,
            categories=categories,
            custom_keywords=custom_keywords,
            custom_rules=custom_rules,
            case_sensitive=case_sensitive,
            manual_only=manual_only,
        )
        excluded = {item.strip() for item in (excluded_originals or set()) if item.strip()}

        filtered_spans = [s for s in spans if s.text.strip() not in excluded]
        if not filtered_spans:
            return text, list(existing_mappings) if existing_mappings else []

        # Map custom keyword -> custom replacement
        rules = parse_custom_keyword_rules(
            custom_keywords=custom_keywords,
            custom_rules=custom_rules,
            case_sensitive=case_sensitive,
        )
        replacement_map: dict[str, str] = {}
        for r in rules:
            if r["replacement"]:
                key = r["keyword"] if case_sensitive else r["keyword"].lower()
                replacement_map[key] = r["replacement"]

        category_counters: dict[str, int] = {}
        original_to_info: dict[tuple[str, str], dict] = {}
        if existing_mappings:
            for item in existing_mappings:
                cat = str(item.get("category", ""))
                orig = str(item.get("original", ""))
                ph = str(item.get("placeholder", ""))
                if not cat or not orig:
                    continue
                norm_key = (cat, orig.strip())
                original_to_info[norm_key] = {
                    "placeholder": ph,
                    "original": orig,
                    "category": cat,
                    "label": str(item.get("label", cat)),
                    "count": int(item.get("count", 0)),
                    "spans": list(item.get("spans", [])),
                }
                category_counters[cat] = category_counters.get(cat, 0) + 1

        use_en = lang == "en"

        # Assign placeholders deterministically by first appearance
        for sp in filtered_spans:
            norm_key = (sp.category, sp.text.strip())
            if norm_key not in original_to_info:
                meta = CATEGORY_LOOKUP.get(sp.category, {})
                tag = meta.get("placeholder_tag_en" if use_en else "placeholder_tag", sp.category)
                label = meta.get("label_en" if use_en else "label", sp.category)
                custom_ph = None
                if sp.category == PIICategory.CUSTOM.value:
                    lk = sp.text.strip() if case_sensitive else sp.text.strip().lower()
                    custom_ph = replacement_map.get(lk)
                if custom_ph:
                    placeholder = custom_ph
                else:
                    category_counters[sp.category] = category_counters.get(sp.category, 0) + 1
                    placeholder = f"[{tag}_{category_counters[sp.category]}]"
                    used_phs = {v["placeholder"] for v in original_to_info.values()}
                    while placeholder in used_phs:
                        category_counters[sp.category] += 1
                        placeholder = f"[{tag}_{category_counters[sp.category]}]"
                original_to_info[norm_key] = {
                    "placeholder": placeholder,
                    "original": sp.text,
                    "category": sp.category,
                    "label": label,
                    "count": 0,
                    "spans": [],
                }
            info = original_to_info[norm_key]
            info["count"] += 1
            info["spans"].append({"start": sp.start, "end": sp.end})

        # Build redacted output
        parts: list[str] = []
        cursor = 0
        for sp in filtered_spans:
            parts.append(text[cursor:sp.start])
            info = original_to_info[(sp.category, sp.text.strip())]
            parts.append(info["placeholder"])
            cursor = sp.end
        parts.append(text[cursor:])

        return "".join(parts), list(original_to_info.values())

    @staticmethod
    def restore_text(text: str, mappings: list[dict]) -> str:
        """Restore placeholders back to original values in a single pass (collision-safe)."""
        if not text or not mappings:
            return text
        ph_to_orig: dict[str, str] = {}
        for item in mappings:
            ph = str(item.get("placeholder", ""))
            orig = str(item.get("original", ""))
            if ph and ph not in ph_to_orig:
                ph_to_orig[ph] = orig
        if not ph_to_orig:
            return text
        # Longest placeholder first so [姓名_10] beats [姓名_1] and swaps never overwrite each other
        ordered_phs = sorted(ph_to_orig.keys(), key=len, reverse=True)
        pattern = re.compile("|".join(re.escape(ph) for ph in ordered_phs))
        return pattern.sub(lambda m: ph_to_orig[m.group(0)], text)

    def audit_redacted_text(
        self,
        redacted_text: str,
        mappings: list[dict] | None = None,
        categories: set[str] | None = None,
        custom_keywords: list[str] | None = None,
        custom_rules: list[dict | object] | None = None,
        excluded_originals: set[str] | None = None,
        case_sensitive: bool = False,
        manual_only: bool = False,
    ) -> dict:
        """Secondary scan over redacted output to detect any residual sensitive values.

        Masks placeholders first so replacement tokens (e.g. [姓名_1] or custom aliases)
        are never falsely flagged as residual PII.
        """
        from app.security_audit import mask_sample

        if not redacted_text:
            return {"passed": True, "residual_pii_count": 0, "residual_samples": [], "warnings": []}

        scrubbed = redacted_text
        if mappings:
            phs = sorted(
                {str(m.get("placeholder", "")) for m in mappings if str(m.get("placeholder", ""))},
                key=len,
                reverse=True,
            )
            if phs:
                ph_re = re.compile("|".join(re.escape(ph) for ph in phs))
                scrubbed = ph_re.sub(lambda m: "□" * len(m.group(0)), scrubbed)

        spans = self.detect_text(
            scrubbed,
            categories=categories,
            custom_keywords=custom_keywords,
            custom_rules=custom_rules,
            case_sensitive=case_sensitive,
            manual_only=manual_only,
        )
        excluded = {item.strip() for item in (excluded_originals or set()) if item.strip()}
        # Only report genuinely residual items (not placeholders or intentionally excluded values)
        residuals = [
            s for s in spans
            if "□" not in s.text and s.text.strip() not in excluded
        ]
        samples = [mask_sample(s.text) for s in residuals[:3]]
        warnings: list[str] = []
        if residuals:
            warnings.append(f"二次掃描仍發現 {len(residuals)} 處疑似殘留敏感資訊，請人工複核。")
        return {
            "passed": len(residuals) == 0,
            "residual_pii_count": len(residuals),
            "residual_samples": samples,
            "warnings": warnings,
        }

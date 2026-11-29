/* Bangla name → English spelling, for the "Name (English)" field: common words from a list (মসজিদ → Masjid, যশোর → Jashore),
   everything else spelled out by sound. It is a starting point the person can correct, never sent without them seeing it. */

const WORDS = {
  'যশোর': 'Jashore', 'ঢাকা': 'Dhaka', 'খুলনা': 'Khulna', 'বেনাপোল': 'Benapole', 'নওয়াপাড়া': 'Noapara',
  'কাচ্চি': 'Kacchi', 'ঘর': 'Ghor', 'বাড়ি': 'Bari', 'বাড়ী': 'Bari', 'ভবন': 'Bhaban', 'হাসপাতাল': 'Hospital', 'ক্লিনিক': 'Clinic',
  'ডায়াগনস্টিক': 'Diagnostic', 'সেন্টার': 'Centre', 'মেডিকেল': 'Medical', 'মেডিক্যাল': 'Medical', 'কলেজ': 'College', 'স্কুল': 'School',
  'বিশ্ববিদ্যালয়': 'University', 'বিদ্যালয়': 'Bidyaloy', 'মাধ্যমিক': 'Madhyamik', 'উচ্চ': 'High', 'মাদ্রাসা': 'Madrasa',
  'মসজিদ': 'Masjid', 'জামে': 'Jame', 'মন্দির': 'Mandir', 'গির্জা': 'Church', 'ঈদগাহ': 'Eidgah', 'বায়তুল': 'Baitul',
  'রেস্টুরেন্ট': 'Restaurant', 'রেস্তোরাঁ': 'Restaurant', 'হোটেল': 'Hotel', 'রিসোর্ট': 'Resort', 'গেস্ট': 'Guest', 'হাউস': 'House',
  'ফার্মেসি': 'Pharmacy', 'ফার্মেসী': 'Pharmacy', 'স্টোর': 'Store', 'স্টোরস': 'Stores', 'শপ': 'Shop', 'ট্রেডার্স': 'Traders',
  'এন্টারপ্রাইজ': 'Enterprise', 'ইলেকট্রিক': 'Electric', 'ইলেকট্রনিক্স': 'Electronics', 'টেলিকম': 'Telecom', 'মোবাইল': 'Mobile',
  'সার্ভিস': 'Service', 'সার্ভিসিং': 'Servicing', 'কোচিং': 'Coaching', 'একাডেমি': 'Academy', 'টেইলার্স': 'Tailors', 'টেইলার': 'Tailor',
  'ব্যাংক': 'Bank', 'লিমিটেড': 'Limited', 'বাজার': 'Bazar', 'মার্কেট': 'Market', 'রোড': 'Road', 'মোড়': 'More', 'প্লাজা': 'Plaza',
  'টাওয়ার': 'Tower', 'কমপ্লেক্স': 'Complex', 'ফুড': 'Food', 'ফুডস': 'Foods', 'কফি': 'Coffee', 'ক্যাফে': 'Cafe', 'বিরিয়ানি': 'Biryani',
  'মিষ্টি': 'Mishti', 'ভান্ডার': 'Bhandar', 'বেকারি': 'Bakery', 'সুইটস': 'Sweets', 'ডেন্টাল': 'Dental', 'আই': 'Eye', 'কেয়ার': 'Care',
  'চেম্বার': 'Chamber', 'ডা.': 'Dr.', 'ডাঃ': 'Dr.', 'সরকারি': 'Government', 'থানা': 'Thana', 'পুলিশ': 'Police', 'ফায়ার': 'Fire',
  'স্টেশন': 'Station', 'বাস': 'Bus', 'কাউন্টার': 'Counter', 'পাম্প': 'Pump', 'পেট্রোল': 'Petrol', 'ফিলিং': 'Filling', 'অফিস': 'Office',
  'পোস্ট': 'Post', 'পার্ক': 'Park', 'নিউ': 'New', 'সিটি': 'City', 'মডেল': 'Model', 'ইন্টারন্যাশনাল': 'International', 'ইসলামী': 'Islami',
  'ইসলামিয়া': 'Islamia', 'আল': 'Al', 'ও': 'and', 'এন্ড': 'and', 'এবং': 'and', 'শাহী': 'Shahi', 'রহমান': 'Rahman', 'রহিম': 'Rahim',
  'করিম': 'Karim', 'আলম': 'Alam', 'হোসেন': 'Hossain', 'ইসলাম': 'Islam', 'আহমেদ': 'Ahmed', 'মোহাম্মদ': 'Mohammad', 'মোঃ': 'Md.',
  'বিসমিল্লাহ': 'Bismillah', 'মদিনা': 'Madina', 'নূর': 'Noor', 'নুর': 'Noor', 'আমিন': 'Amin', 'জনতা': 'Janata', 'সোনালী': 'Sonali',
  'রূপালী': 'Rupali', 'অগ্রণী': 'Agrani', 'পূবালী': 'Pubali', 'প্রাইম': 'Prime', 'সেবা': 'Seba', 'ঔষধালয়': 'Aushadhalay',
  'বস্ত্রালয়': 'Bastralay', 'বিতান': 'Bitan', 'ঘাট': 'Ghat', 'মেস': 'Mess', 'ছাত্রাবাস': 'Hostel', 'হোস্টেল': 'Hostel', 'পাঠাগার': 'Library',
  'লাইব্রেরি': 'Library', 'গ্রিন': 'Green', 'লাইন': 'Line', 'সিনেমা': 'Cinema', 'হল': 'Hall', 'প্লাম্বিং': 'Plumbing', 'হোমিও': 'Homeo',
  'ফ্যাশন': 'Fashion', 'গার্মেন্টস': 'Garments', 'কম্পিউটার': 'Computer', 'স্টুডিও': 'Studio', 'পার্লার': 'Parlour',
  'বিউটি': 'Beauty', 'জুয়েলার্স': 'Jewellers', 'হার্ডওয়্যার': 'Hardware', 'গ্যাস': 'Gas', 'অটো': 'Auto', 'মোটরস': 'Motors', 'ওয়ার্কশপ': 'Workshop', 'কমিউনিটি': 'Community', 'জেনারেল': 'General', 'শয্যা': 'Bed', 'বিশিষ্ট': '', 'আধুনিক': 'Modern',
};

const CONS = { 'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng', 'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n', 'ট': 't', 'ঠ': 'th',
  'ড': 'd', 'ঢ': 'dh', 'ণ': 'n', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n', 'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'bh', 'ম': 'm',
  'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh', 'স': 's', 'হ': 'h', '\u09DC': 'r', '\u09DD': 'rh', '\u09DF': 'y', 'ৎ': 't' };
const KAR = { 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou' };
const VOWEL = { 'অ': 'a', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'ঋ': 'ri', 'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou' };
const HASANTA = '্', DIGITS = '০১২৩৪৫৬৭৮৯';

// One word by sound. Each consonant carries an "a" unless a vowel sign follows; that "a" is dropped at the end of the word and
// between two sounded syllables (রহমান → rahman, মসজিদ → masjid, বকচর → bakchar).
function sound(word) {
  const t = [];                      // syllables: { c: consonants, v: vowel text, own: vowel written, not inherent }
  let i = 0;
  while (i < word.length) {
    const ch = word[i];
    if (VOWEL[ch]) { t.push({ c: '', v: VOWEL[ch], own: true }); i++; continue; }
    if (DIGITS.includes(ch)) { t.push({ c: String(DIGITS.indexOf(ch)), v: '', own: true }); i++; continue; }
    if (CONS[ch]) {
      let c = CONS[ch]; i++;
      while (word[i] === HASANTA && CONS[word[i + 1]]) {          // a joined consonant: ক্ষ, ন্দ, র-ফলা, য-ফলা, ব-ফলা
        const n = word[i + 1];
        c += n === 'য' ? 'y' : n === 'ব' ? '' : CONS[n];         // ব-ফলা is not said (দ্বীন → din)
        i += 2;
      }
      if (word[i] === HASANTA) { t.push({ c, v: '', own: true }); i++; continue; }
      if (KAR[word[i]]) { t.push({ c, v: KAR[word[i]], own: true }); i++; }
      else t.push({ c, v: 'a', own: false });
      if (word[i] === 'ং') { t[t.length - 1].v += 'ng'; i++; }
      else if (word[i] === 'ঃ') { t[t.length - 1].v += 'h'; i++; }
      else if (word[i] === 'ঁ') i++;
      continue;
    }
    if (ch === 'ং') { t.push({ c: 'ng', v: '', own: true }); i++; continue; }
    if (/[a-z0-9.'&]/i.test(ch)) { t.push({ c: ch, v: '', own: true }); i++; continue; }
    i++;                               // ঁ and anything else
  }
  // right to left, so each choice sees the one after it already made
  for (let n = t.length - 1; n > 0; n--) {
    const s = t[n];
    if (s.own || !s.v.startsWith('a')) continue;
    if (n === t.length - 1 || (t[n - 1].v && t[n + 1].v)) s.v = s.v.slice(1);
  }
  return t.map(s => s.c + s.v).join('');
}

const cap = w => w ? w[0].toUpperCase() + w.slice(1) : w;
// ড়, ঢ়, য় are often typed as the base letter plus a dot (়); treat both the same
const tidy = s => String(s || '').normalize('NFC').replace(/ড়/g, 'ড়').replace(/ঢ়/g, 'ঢ়').replace(/য়/g, 'য়');
const WORD = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [tidy(k), v]));
const one = w => WORD[w] != null ? WORD[w] : /[ঀ-৿]/.test(w) ? cap(sound(w)) : w;     // a word already in English stays

export function toEnglishName(bn) {
  return tidy(bn).trim().split(/\s+/).map(w => {
    const bare = w.replace(/[,।!?]+$/, ''), end = w.slice(bare.length).replace(/।/g, '.');
    return bare.split('-').map(one).filter(Boolean).join('-') + end;    // আল-আকসা → Al-Aksa
  }).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

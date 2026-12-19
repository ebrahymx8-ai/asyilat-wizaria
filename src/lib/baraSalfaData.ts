import type { SectionId } from "./sections";

export interface BaraSalfaWordItem {
  id: string;
  word: string;
  category: string;
}

const BOYS_WORDS: Array<{ word: string; category: string }> = [
  // سيارات ومواتر
  { word: "لاندكروزر", category: "سيارات ومواتر 🚙" },
  { word: "شاص", category: "سيارات ومواتر 🚙" },
  { word: "باترول", category: "سيارات ومواتر 🚙" },
  { word: "كمارو", category: "سيارات ومواتر 🚙" },
  { word: "موستنق", category: "سيارات ومواتر 🚙" },
  { word: "دباب صحراوي", category: "سيارات ومواتر 🚙" },
  { word: "مغسلة سيارات", category: "سيارات ومواتر 🚙" },
  { word: "تطعيس في النفود", category: "سيارات ومواتر 🚙" },
  { word: "محطة بنزين على خط سفر", category: "سيارات ومواتر 🚙" },
  // كورة ورياضة
  { word: "ضربة جزاء", category: "كورة ورياضة ⚽" },
  { word: "حكم الفار (VAR)", category: "كورة ورياضة ⚽" },
  { word: "دوري روشن", category: "كورة ورياضة ⚽" },
  { word: "نهائي دوري أبطال أوروبا", category: "كورة ورياضة ⚽" },
  { word: "تمرين حديد في النادي", category: "كورة ورياضة ⚽" },
  { word: "ملعب حارة", category: "كورة ورياضة ⚽" },
  { word: "حارس مرمى", category: "كورة ورياضة ⚽" },
  { word: "بادل (Padel)", category: "كورة ورياضة ⚽" },
  // أكل وكشتات
  { word: "كبسة حاشي", category: "أكل وكشتات 🍖" },
  { word: "مندي لحم", category: "أكل وكشتات 🍖" },
  { word: "شاورما صاج", category: "أكل وكشتات 🍖" },
  { word: "شاي جمر", category: "أكل وكشتات 🍖" },
  { word: "دلة قهوة سعودية", category: "أكل وكشتات 🍖" },
  { word: "معصوب بالقشطة", category: "أكل وكشتات 🍖" },
  { word: "برقر مشوي عالفحم", category: "أكل وكشتات 🍖" },
  { word: "كشتة بر في الشتاء", category: "أكل وكشتات 🍖" },
  { word: "مخيم شباب", category: "أكل وكشتات 🍖" },
  { word: "فطور كبده وتميس", category: "أكل وكشتات 🍖" },
  // ألعاب وتقنية
  { word: "بلايستيشن 5", category: "ألعاب وتقنية 🎮" },
  { word: "لعبة بلوت", category: "ألعاب وتقنية 🎮" },
  { word: "لعبة فيفا (EA FC)", category: "ألعاب وتقنية 🎮" },
  { word: "كول أوف ديوتي", category: "ألعاب وتقنية 🎮" },
  { word: "قراند (GTA)", category: "ألعاب وتقنية 🎮" },
  { word: "ببجي (PUBG)", category: "ألعاب وتقنية 🎮" },
  { word: "سماعة قيمنق", category: "ألعاب وتقنية 🎮" },
  { word: "استراحة شباب", category: "طلعات وأماكن 🏕️" },
  { word: "حلاق الحي", category: "طلعات وأماكن 🏕️" },
  { word: "كورنيش البحر", category: "طلعات وأماكن 🏕️" },
  { word: "قهوة مختصة", category: "طلعات وأماكن 🏕️" },
  { word: "شماغ وعقال", category: "أغراض يومية 🧢" },
  { word: "شاحن متنقل", category: "أغراض يومية 🧢" },
  { word: "نظارة شمسية", category: "أغراض يومية 🧢" },
  { word: "ساعة ذكية", category: "أغراض يومية 🧢" },
];

const GIRLS_WORDS: Array<{ word: string; category: string }> = [
  // قهوة وحلويات
  { word: "ماتشا لاتيه", category: "قهوة وحلويات 🧋" },
  { word: "سبانش لاتيه بارد", category: "قهوة وحلويات 🧋" },
  { word: "كوكيز محشي نوتيلا", category: "قهوة وحلويات 🧋" },
  { word: "تشيز كيك توت", category: "قهوة وحلويات 🧋" },
  { word: "كرواسون فستق", category: "قهوة وحلويات 🧋" },
  { word: "كوفي شوب هادي", category: "قهوة وحلويات 🧋" },
  { word: "أساي بول", category: "قهوة وحلويات 🧋" },
  { word: "تراميسو", category: "قهوة وحلويات 🧋" },
  // عناية وجمال
  { word: "عطر عود وفانيلا", category: "عناية وجمال ✨" },
  { word: "ماسك وجه ليلي", category: "عناية وجمال ✨" },
  { word: "مناكير فرنسي", category: "عناية وجمال ✨" },
  { word: "ليب قلوس (Lip Gloss)", category: "عناية وجمال ✨" },
  { word: "سيروم فيتامين سي", category: "عناية وجمال ✨" },
  { word: "صالون تجميل", category: "عناية وجمال ✨" },
  { word: "استشوار شعر", category: "عناية وجمال ✨" },
  { word: "مرطب شفاه", category: "عناية وجمال ✨" },
  // موضة وأناقة
  { word: "عباية سوداء ناعمة", category: "موضة وأناقة 👜" },
  { word: "شنطة يد صغيرة", category: "موضة وأناقة 👜" },
  { word: "فستان سهرة", category: "موضة وأناقة 👜" },
  { word: "تسوق أونلاين", category: "موضة وأناقة 👜" },
  { word: "سلسال ذهب ناعم", category: "موضة وأناقة 👜" },
  { word: "كعب عالي", category: "موضة وأناقة 👜" },
  { word: "نظارة شمسية أنيقة", category: "موضة وأناقة 👜" },
  { word: "طقم بيجاما حرير", category: "موضة وأناقة 👜" },
  // طلعات وذكريات
  { word: "تجمّع بنات في الويكند", category: "طلعات وذكريات 🌸" },
  { word: "باقة ورد وردي", category: "طلعات وذكريات 🌸" },
  { word: "تصوير ستوري قهوة", category: "طلعات وذكريات 🌸" },
  { word: "شمعة معطرة", category: "طلعات وذكريات 🌸" },
  { word: "رحلة مول وتخفيضات", category: "طلعات وذكريات 🌸" },
  { word: "مطعم إيطالي", category: "طلعات وذكريات 🌸" },
  { word: "نادي بيلاتس", category: "طلعات وذكريات 🌸" },
  { word: "مفكرة يومية (Journal)", category: "طلعات وذكريات 🌸" },
  { word: "هدية عيد ميلاد مفاجئة", category: "طلعات وذكريات 🌸" },
  { word: "سهرة أفلام ومسلسلات", category: "طلعات وذكريات 🌸" },
  { word: "شاطئ وقت الغروب", category: "طلعات وذكريات 🌸" },
  { word: "قطة صغيرة لطيفة", category: "أشياء لطيفة 🧸" },
  { word: "دبدوب وردي كبير", category: "أشياء لطيفة 🧸" },
  { word: "كوب حراري (Stanley)", category: "أشياء لطيفة 🧸" },
  { word: "سماعة أبل (AirPods)", category: "أشياء لطيفة 🧸" },
  { word: "كاميرا فورية (Polaroid)", category: "أشياء لطيفة 🧸" },
];

const KIDS_WORDS: Array<{ word: string; category: string }> = [
  // حيوانات لطيفة
  { word: "أسد", category: "حيوانات 🦁" },
  { word: "بطريق", category: "حيوانات 🦁" },
  { word: "دولفين", category: "حيوانات 🦁" },
  { word: "زرافة", category: "حيوانات 🦁" },
  { word: "فيل", category: "حيوانات 🦁" },
  { word: "أرنب", category: "حيوانات 🦁" },
  { word: "باندا", category: "حيوانات 🦁" },
  { word: "فراشة", category: "حيوانات 🦁" },
  { word: "سلحفاة", category: "حيوانات 🦁" },
  { word: "ببغاء", category: "حيوانات 🦁" },
  // أكل وحلويات
  { word: "آيس كريم", category: "أكل لذيذ 🍦" },
  { word: "بيتزا", category: "أكل لذيذ 🍦" },
  { word: "فراولة", category: "أكل لذيذ 🍦" },
  { word: "بطاطس مقلية", category: "أكل لذيذ 🍦" },
  { word: "دونات بالشوكولاتة", category: "أكل لذيذ 🍦" },
  { word: "فشار", category: "أكل لذيذ 🍦" },
  { word: "بطيخ", category: "أكل لذيذ 🍦" },
  { word: "عصير برتقال", category: "أكل لذيذ 🍦" },
  { word: "بان كيك بالعسل", category: "أكل لذيذ 🍦" },
  { word: "موز", category: "أكل لذيذ 🍦" },
  // ألعاب وهوايات
  { word: "مكعبات ليقو", category: "ألعاب وهوايات 🎈" },
  { word: "دراجة هوائية", category: "ألعاب وهوايات 🎈" },
  { word: "كرة قدم", category: "ألعاب وهوايات 🎈" },
  { word: "طائرة ورقية", category: "ألعاب وهوايات 🎈" },
  { word: "بالون ملون", category: "ألعاب وهوايات 🎈" },
  { word: "أرجوحة في الحديقة", category: "ألعاب وهوايات 🎈" },
  { word: "صلصال ملون", category: "ألعاب وهوايات 🎈" },
  { word: "لعبة الغميضة", category: "ألعاب وهوايات 🎈" },
  { word: "ماين كرافت", category: "ألعاب وهوايات 🎈" },
  { word: "روبوت ذكي", category: "ألعاب وهوايات 🎈" },
  // مغامرة وكرتون وطبيعة
  { word: "سبونج بوب", category: "كرتون ومغامرة 🌟" },
  { word: "سبايدرمان", category: "كرتون ومغامرة 🌟" },
  { word: "توم وجيري", category: "كرتون ومغامرة 🌟" },
  { word: "صاروخ فضائي", category: "كرتون ومغامرة 🌟" },
  { word: "قوس قزح", category: "الطبيعة والمدرسة 🌈" },
  { word: "شمس مشرقة", category: "الطبيعة والمدرسة 🌈" },
  { word: "رجل ثلج", category: "الطبيعة والمدرسة 🌈" },
  { word: "حقيبة المدرسة", category: "الطبيعة والمدرسة 🌈" },
  { word: "أقلام تلوين", category: "الطبيعة والمدرسة 🌈" },
  { word: "حديقة الحيوانات", category: "الطبيعة والمدرسة 🌈" },
  { word: "ملاهي وألعاب", category: "الطبيعة والمدرسة 🌈" },
  { word: "سفينة قراصنة", category: "كرتون ومغامرة 🌟" },
];

const COUPLES_WORDS: Array<{ word: string; category: string }> = [
  // مواعيد وطلعات
  { word: "أول لقاء بيننا", category: "ذكريات ومواعيد 💘" },
  { word: "عشاء على ضوء الشموع", category: "ذكريات ومواعيد 💘" },
  { word: "تمشية على البحر وقت الغروب", category: "ذكريات ومواعيد 💘" },
  { word: "مشوار سيارة آخر الليل", category: "ذكريات ومواعيد 💘" },
  { word: "قهوة الصباح معاً", category: "ذكريات ومواعيد 💘" },
  { word: "سهرة أفلام وفشار", category: "ذكريات ومواعيد 💘" },
  { word: "مطعمنا المفضل", category: "ذكريات ومواعيد 💘" },
  { word: "رحلة سفر مفاجئة", category: "ذكريات ومواعيد 💘" },
  { word: "شهر العسل", category: "ذكريات ومواعيد 💘" },
  { word: "تخييم تحت النجوم", category: "ذكريات ومواعيد 💘" },
  // مشاعر وهدايا
  { word: "باقة ورد أحمر", category: "مشاعر وهدايا 🌹" },
  { word: "رسالة حب مكتوبة بخط اليد", category: "مشاعر وهدايا 🌹" },
  { word: "هدية مفاجئة بدون مناسبة", category: "مشاعر وهدايا 🌹" },
  { word: "غيرة لطيفة", category: "مشاعر وهدايا 🌹" },
  { word: "الذكرى السنوية", category: "مشاعر وهدايا 🌹" },
  { word: "مكالمة قبل النوم", category: "مشاعر وهدايا 🌹" },
  { word: "صورة تجمعنا للذكرى", category: "مشاعر وهدايا 🌹" },
  { word: "أغنيتنا الخاصة", category: "مشاعر وهدايا 🌹" },
  { word: "خاتم الخطوبة", category: "مشاعر وهدايا 🌹" },
  { word: "دبلة الزواج", category: "مشاعر وهدايا 🌹" },
  // يوميات ثنائية
  { word: "اختيار المطعم اللي يطوّل ساعة", category: "يوميات ثنائية ✨" },
  { word: "الطبخ سوا في المطبخ", category: "يوميات ثنائية ✨" },
  { word: "الاختلاف على درجة المكيف", category: "يوميات ثنائية ✨" },
  { word: "سرقة البطانية وقت النوم", category: "يوميات ثنائية ✨" },
  { word: "فطور يوم الجمعة", category: "يوميات ثنائية ✨" },
  { word: "رسالة صباح الخير", category: "يوميات ثنائية ✨" },
  { word: "صلحة بعد زعل خفيف", category: "يوميات ثنائية ✨" },
  { word: "مفاجأة عيد ميلاد", category: "يوميات ثنائية ✨" },
  { word: "رحلة تسوق مشتركة", category: "يوميات ثنائية ✨" },
  { word: "بيت الأحلام", category: "يوميات ثنائية ✨" },
  // أكل وجمعات
  { word: "شوكولاتة بلجيكية", category: "أكل ومزاج 🍫" },
  { word: "آيس كريم في الشتاء", category: "أكل ومزاج 🍫" },
  { word: "مقهى رومانسي هادئ", category: "أكل ومزاج 🍫" },
  { word: "عطر يذكّرني فيك", category: "أكل ومزاج 🍫" },
  { word: "سفر إلى إيطاليا", category: "سفر وأحلام ✈️" },
  { word: "سفر إلى سويسرا", category: "سفر وأحلام ✈️" },
  { word: "جزيرة المالديف", category: "سفر وأحلام ✈️" },
  { word: "جواز السفر", category: "سفر وأحلام ✈️" },
  { word: "الجلوس بجانب شباك الطائرة", category: "سفر وأحلام ✈️" },
  { word: "تخطيط إجازة الويكند", category: "سفر وأحلام ✈️" },
];

function tagPool(
  prefix: string,
  list: Array<{ word: string; category: string }>
): BaraSalfaWordItem[] {
  return list.map((item, idx) => ({
    id: `${prefix}_bs_${idx + 1}`,
    word: item.word,
    category: item.category,
  }));
}

const POOLS: Record<SectionId, BaraSalfaWordItem[]> = {
  boys: tagPool("boys", BOYS_WORDS),
  girls: tagPool("girls", GIRLS_WORDS),
  kids: tagPool("kids", KIDS_WORDS),
  couples: tagPool("couples", COUPLES_WORDS),
};

export function getBaraSalfaPool(section: SectionId): BaraSalfaWordItem[] {
  return POOLS[section] ?? POOLS.couples;
}

export function drawBaraSalfaWord(
  section: SectionId,
  usedWordIds: string[],
  excludeWordId?: string | null
): {
  item: BaraSalfaWordItem;
  usedWordIds: string[];
  recycled: boolean;
} {
  const pool = getBaraSalfaPool(section);
  const usedSet = new Set(usedWordIds);

  const unused = pool.filter(
    (item) => !usedSet.has(item.id) && item.id !== excludeWordId
  );

  if (unused.length > 0) {
    const picked = unused[Math.floor(Math.random() * unused.length)];
    return {
      item: picked,
      usedWordIds: [...usedWordIds, picked.id],
      recycled: false,
    };
  }

  // Recycled cycle smoothly once all words in the section have been used
  const freshPool = pool.filter((item) => item.id !== excludeWordId);
  const candidates = freshPool.length > 0 ? freshPool : pool;
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    item: picked,
    usedWordIds: [picked.id],
    recycled: true,
  };
}

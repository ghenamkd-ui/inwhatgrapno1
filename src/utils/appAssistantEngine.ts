import type { User } from '../types';
import { getAppLanguage, isAdminOrAssistant, isPrimaryAdmin } from './api';

export type AppGuideNavTab =
  | 'feed'
  | 'reels'
  | 'chats'
  | 'studio'
  | 'oman-news'
  | 'innovations'
  | 'games'
  | 'challenges'
  | 'grap-ai'
  | 'profile'
  | 'admin';

export interface AssistantCommandResult {
  reply: string;
  navigateTo?: AppGuideNavTab;
  navigateLabel?: string;
  openCreateKind?: 'post' | 'reel' | 'story';
  toggleDark?: boolean;
}

export interface AppSpecSection {
  id: string;
  title: string;
  tab: AppGuideNavTab;
  badge: string;
  summary: string;
  specs: string[];
}

export const APP_SPECIFICATIONS: AppSpecSection[] = [
  {
    id: 'feed-reels',
    title: 'الرئيسية والريلز والقصص',
    tab: 'feed',
    badge: 'تواصل مرئي',
    summary: 'منصة نشر متكاملة تجمع المنشورات، الريلز بالتقليب العمودي، وقصص 24 ساعة مع تكبير الصور والفيديو.',
    specs: [
      'إعجاب، تعليقات تفاعلية، حفظ المنشورات، ومشاركة فورية في الدردشات',
      'تكبير وتفقد الوسائط بملء الشاشة',
      'رفع صور ومقاطع ريلز وقصص عالية الدقة',
    ],
  },
  {
    id: 'chats-streaks',
    title: 'الدردشة، المكالمات، وستريك سناب',
    tab: 'chats',
    badge: 'اتصال فوري',
    summary: 'محادثات خاصة وقروبات جماعية مع مكالمات صوت وفيديو ونظام ستريك يومي مثل سناب شات.',
    specs: [
      'رسائل نصية وصوتية وصور وفيديو وردود مباشرة وحالة الكتابة',
      'كاميرا الستريك اليومية لرفع عداد الأيام المتتالية ونقاط السناب',
      'مكالمات صوتية ومرئية مجانية ومباشرة داخل التطبيق',
    ],
  },
  {
    id: 'studio',
    title: 'استوديو التصاميم والعروض التقديمية بالأوامر',
    tab: 'studio',
    badge: 'بدون خادم خارجي',
    summary: 'مصمم متكامل للصور والفيديو والعروض التقديمية حتى 20 شريحة عبر أوامرك الفورية وتصدير PDF وWord.',
    specs: [
      'إنشاء فوري للعرض التقديمي على جهازك بدون أخطاء أو انتظار',
      'شريط أوامر مباشر لتعديل الشرائح: «ضيف لي... للشريحة»، تغيير الخلفية، إضافة شرائح، التكرار والتنسيق',
      'انتقالات بوربوينت احترافية وتصدير PDF وWord وPNG وفيديو WebM',
    ],
  },
  {
    id: 'biometric',
    title: 'الدخول بكلمة مرور الحساب وتعدد الحسابات',
    tab: 'profile',
    badge: 'أمان وبساطة',
    summary: 'في المرات القادمة يظهر حسابك مباشرة وتكتب كلمة مرور الحساب فقط للدخول دون إعادة كتابة البريد أو اسم المستخدم.',
    specs: [
      'قائمة سريعة لكتابة كلمة مرور الحساب فقط عند فتح التطبيق مجدداً',
      'إدارة الحسابات والتبديل بينها أثناء جلستك الحالية بضغطة زر',
      'حفظ نسخة احتياطية كاملة للحساب واستعادتها في أي وقت',
    ],
  },
  {
    id: 'games',
    title: 'ساحة الشطرنج 1v1 والمسابقات',
    tab: 'games',
    badge: 'لعب أونلاين',
    summary: 'غرف شطرنج 1 ضد 1 مع مكالمة صوتية مدمجة أثناء اللعب ومسابقات أسبوعية للمراكز الثلاثة الأولى.',
    specs: [
      'اللعب ضد صديق أونلاين أو ضد الكمبيوتر أو على نفس الجهاز',
      'غرف صوتية فورية داخل طاولة الشطرنج وتحديات على نقاط الصدارة',
      'مشاركة انتصاراتك مباشرة في الصفحة الرئيسية',
    ],
  },
  {
    id: 'oman-news',
    title: 'بوابة أخبار سلطنة عُمان',
    tab: 'oman-news',
    badge: 'تحديث مستمر',
    summary: 'متابعة أخبار الإجازات الرسمية، الاقتصاد، المجتمع، الثقافة، والرياضة في سلطنة عُمان.',
    specs: [
      'تصنيفات واضحة وبحث فوري في الأخبار العُمانية',
      'روابط ومصادر موثقة مع إمكانية مشاركة الخبر مع المجتمع',
    ],
  },
  {
    id: 'innovations',
    title: 'قسم الابتكارات العلمية',
    tab: 'innovations',
    badge: 'أفكار ومشاريع',
    summary: 'مساحة لعرض التجارب والابتكارات العلمية ومشاريع الطلبة والمبدعين ومناقشتها.',
    specs: [
      'نشر تفاصيل الابتكار والهدف والفئة العلمية والتصويت والمشاركة',
      'إمكانية اعتماد ومراجعة الابتكارات من الإدارة',
    ],
  },
  {
    id: 'challenges',
    title: 'التحديات المجتمعية وإعلان الفائزين',
    tab: 'challenges',
    badge: 'جوائز ونقاط',
    summary: 'تحديات دورية يشارك فيها الأعضاء بإبداعاتهم ويُعتمد الفائزون رسمياً مع مكافآت النقاط.',
    specs: [
      'رفع المشاركات والتفاعل والتشجيع داخل صفحة التحدي',
      'لوحة شرف دائمة للفائزين في كل تحدٍ',
    ],
  },
];

export const APP_SPECIFICATIONS_EN: AppSpecSection[] = [
  {
    id: 'feed-reels',
    title: 'Feed, Reels & 24h Stories',
    tab: 'feed',
    badge: 'Visual Social',
    summary: 'An integrated publishing hub combining posts, vertical-swipe Reels, and 24-hour Stories (including Close Friends).',
    specs: [
      'Likes, interactive comments, saved posts, and instant chat sharing',
      'Fullscreen pinch-to-zoom media viewer',
      'Upload high-resolution photos, reels, and stories',
    ],
  },
  {
    id: 'chats-streaks',
    title: 'Chats, Calls & Snap Streaks',
    tab: 'chats',
    badge: 'Instant Connect',
    summary: 'Private chats and group rooms with voice/video calls and a daily Snap Streak system.',
    specs: [
      'Text, voice notes, photos, videos, replies, and typing indicators',
      'Daily streak camera to grow your consecutive days and Snap score',
      'Free 1-on-1 and group voice & video calls inside the app',
    ],
  },
  {
    id: 'studio',
    title: 'Design & Command Presentation Studio',
    tab: 'studio',
    badge: 'On-Device',
    summary: 'Full studio for graphics, video, and presentations up to 20 slides via instant commands with PDF & Word export.',
    specs: [
      'Instant on-device slide deck generation with zero server wait',
      'Direct command bar to edit slides, backgrounds, layouts, and themes',
      'PowerPoint-style transitions and PDF, Word, PNG & WebM export',
    ],
  },
  {
    id: 'biometric',
    title: 'Password Unlock & Multi-Account',
    tab: 'profile',
    badge: 'Simple & Safe',
    summary: 'On return visits, your remembered profile appears right away so you only enter your password.',
    specs: [
      'Quick unlock screen requiring only your account password',
      'Switch between saved accounts during your session with one tap',
      'Full account backup export and instant restore anytime',
    ],
  },
  {
    id: 'games',
    title: '1v1 Chess Arena & Contests',
    tab: 'games',
    badge: 'Online Play',
    summary: '1v1 chess rooms with built-in voice chat during matches and weekly leaderboard contests.',
    specs: [
      'Play online vs friends, vs AI, or pass-and-play locally',
      'Live voice rooms at the chessboard and leaderboard challenges',
      'Share victories straight to the main feed',
    ],
  },
  {
    id: 'oman-news',
    title: 'Oman News Portal',
    tab: 'oman-news',
    badge: 'Live Updates',
    summary: 'Follow official holidays, economy, society, culture, and sports news in the Sultanate of Oman.',
    specs: [
      'Clear categories and instant search across Oman news',
      'Verified sources with one-tap sharing to the community',
    ],
  },
  {
    id: 'innovations',
    title: 'Scientific Innovations',
    tab: 'innovations',
    badge: 'Ideas & Projects',
    summary: 'A dedicated space to showcase experiments, scientific inventions, and student projects.',
    specs: [
      'Publish project goals, scientific category, voting, and discussion',
      'Admin review and official verification badges',
    ],
  },
  {
    id: 'challenges',
    title: 'Community Challenges & Winners',
    tab: 'challenges',
    badge: 'Rewards & Points',
    summary: 'Periodic creative challenges where members submit entries and winners are officially crowned.',
    specs: [
      'Submit entries, react, and support participants inside each challenge',
      'Permanent Winners Hall of Fame for every challenge',
    ],
  },
];

export function getAppSpecifications(lang: 'ar' | 'en' = getAppLanguage()): AppSpecSection[] {
  return lang === 'en' ? APP_SPECIFICATIONS_EN : APP_SPECIFICATIONS;
}

export function describeUserIdentity(me: User, lang: 'ar' | 'en' = getAppLanguage()): string {
  if (lang === 'en') {
    const verifiedPart = me.isVerified ? ' (Verified Blue Check)' : '';
    if (isPrimaryAdmin(me)) {
      return `You are the App Director ${me.fullName} (@${me.username})${verifiedPart} with full administrative permissions.`;
    }
    if (me.role === 'assistant_admin') {
      return `You are Assistant Admin ${me.fullName} (@${me.username})${verifiedPart} with moderation and content management permissions.`;
    }
    return `You are ${me.fullName} (@${me.username})${verifiedPart}.`;
  }
  const verifiedPart = me.isVerified ? ' (حساب موثّق بالشارة الزرقاء)' : '';
  if (isPrimaryAdmin(me)) {
    return `أنت رئيس التطبيق ${me.fullName} (@${me.username})${verifiedPart} ولك كامل الصلاحيات الإدارية.`;
  }
  if (me.role === 'assistant_admin') {
    return `أنت مساعد رئيس التطبيق ${me.fullName} (@${me.username})${verifiedPart} وتملك صلاحيات الإشراف وإدارة المحتوى.`;
  }
  return `أنت ${me.fullName} (@${me.username})${verifiedPart}.`;
}

function normalizeArabicText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '');
}

export function runAppAssistantCommand(
  rawInput: string,
  me: User,
  lang: 'ar' | 'en' = getAppLanguage()
): AssistantCommandResult {
  const text = rawInput.trim();
  const norm = normalizeArabicText(text);
  const en = lang === 'en';
  const tr = (ar: string, enStr: string) => (en ? enStr : ar);

  if (!norm) {
    return {
      reply: tr(
        'اكتب لي ما تريد فعله، مثل: «ادخلني إلى الألعاب» أو «ما مواصفات التطبيق؟».',
        'Type what you want to do, e.g. "Open Games" or "What are the app features?".'
      ),
    };
  }

  // 1. Direct navigation triggers
  const wantsNav =
    /(ادخلني|دخلني|ودني|خذني|افتح|انتقل|روح|اذهب|شغل|اريد ادخل|ابغى ادخل|ابا ادخل|وجهني|go to|open|navigate|show|enter)/.test(
      norm
    ) || norm.split(/\s+/).length <= 3;

  if (/(العاب|الالعاب|لعبه|شطرنج|مسابقات|games|chess)/.test(norm) && wantsNav) {
    return {
      reply: tr(
        'تم! جاري إدخالك إلى قسم الألعاب وساحة الشطرنج 1v1 الآن.',
        'Done! Opening the Games & 1v1 Chess Arena now.'
      ),
      navigateTo: 'games',
      navigateLabel: tr('الألعاب', 'Games'),
    };
  }

  if (/(دردش|محادث|رسائل|قروب|ستريك|مكالم|سناب|chat|chats|messages)/.test(norm) && wantsNav) {
    return {
      reply: tr(
        'تم! أنقلك الآن إلى قسم الدردشة والمحادثات والمكالمات.',
        'Done! Taking you to Chats, Groups & Calls now.'
      ),
      navigateTo: 'chats',
      navigateLabel: tr('الدردشة', 'Chats'),
    };
  }

  if (/(ريلز|مقاطع|فيديوهات|reels|videos)/.test(norm) && wantsNav) {
    return {
      reply: tr(
        'تم! جاري فتح شاشة الريلز التفاعلية الآن.',
        'Done! Opening interactive Reels now.'
      ),
      navigateTo: 'reels',
      navigateLabel: tr('الريلز', 'Reels'),
    };
  }

  if (
    /(تصاميم|استوديو|عرض تقديمي|عروض|شرائح|كانفا|بوربوينت|studio|design|slides)/.test(norm) &&
    wantsNav &&
    !/(كيف|how)/.test(norm)
  ) {
    return {
      reply: tr(
        'تم! جاري فتح استوديو التصاميم والعروض التقديمية الآن.',
        'Done! Opening the Design & Presentation Studio now.'
      ),
      navigateTo: 'studio',
      navigateLabel: tr('التصاميم', 'Studio'),
    };
  }

  if (/(اخبار|عمان|اجاز|oman|news)/.test(norm) && wantsNav && !/(كيف|how)/.test(norm)) {
    return {
      reply: tr(
        'تم! جاري فتح بوابة أخبار سلطنة عُمان الآن.',
        'Done! Opening the Oman News Portal now.'
      ),
      navigateTo: 'oman-news',
      navigateLabel: tr('أخبار عُمان', 'Oman News'),
    };
  }

  if (/(ابتكار|علمي|ابتكارات|اختراع|innovations|science)/.test(norm) && wantsNav) {
    return {
      reply: tr(
        'تم! جاري فتح قسم الابتكارات العلمية الآن.',
        'Done! Opening Scientific Innovations now.'
      ),
      navigateTo: 'innovations',
      navigateLabel: tr('الابتكارات العلمية', 'Innovations'),
    };
  }

  if (/(تحدي|تحديات|فائز|challenges)/.test(norm) && wantsNav && !/(كيف|how)/.test(norm)) {
    return {
      reply: tr(
        'تم! جاري فتح قسم التحديات المجتمعية الآن.',
        'Done! Opening Community Challenges now.'
      ),
      navigateTo: 'challenges',
      navigateLabel: tr('التحديات', 'Challenges'),
    };
  }

  if (/(دليل|مواصفات|مقارنه|شرح التطبيق|guide|features|specs)/.test(norm) && wantsNav && !/(ما هي|اشرح|what are)/.test(norm)) {
    return {
      reply: tr(
        'تم! جاري فتح صفحة دليل التطبيق ومواصفاته الكاملة الآن.',
        'Done! Opening the App Guide & Specifications now.'
      ),
      navigateTo: 'grap-ai',
      navigateLabel: tr('دليل التطبيق', 'App Guide'),
    };
  }

  if (
    /(حسابي|ملفي|بروفايل|اعدادات|profile|settings|account)/.test(norm) &&
    wantsNav &&
    !/(كيف|how)/.test(norm)
  ) {
    return {
      reply: tr(
        'تم! جاري نقلك إلى صفحة حسابك الشخصي والنسخة الاحتياطية.',
        'Done! Taking you to your Profile & Settings now.'
      ),
      navigateTo: 'profile',
      navigateLabel: tr('حسابي', 'Profile'),
    };
  }

  if (/(رئيسيه|صفحه رئيسيه|منشورات|feed|home)/.test(norm) && wantsNav) {
    return {
      reply: tr(
        'تم! جاري العودة إلى الصفحة الرئيسية والقصص.',
        'Done! Returning to Home Feed & Stories.'
      ),
      navigateTo: 'feed',
      navigateLabel: tr('الرئيسية', 'Home'),
    };
  }

  if (/(اداره|لوحه التحكم|لوحه المدير|البلاغات|المساعدين|admin)/.test(norm) && wantsNav) {
    if (isAdminOrAssistant(me)) {
      return {
        reply: isPrimaryAdmin(me)
          ? tr(
              'حاضر يا رئيس التطبيق! جاري فتح لوحة الإدارة والتحكم الكامل.',
              'Right away, App Director! Opening the Admin Control Panel.'
            )
          : tr(
              'حاضر يا مساعد الرئيس! جاري فتح لوحة الإدارة والإشراف الآن.',
              'Right away, Assistant Admin! Opening the Moderation Panel.'
            ),
        navigateTo: 'admin',
        navigateLabel: tr('لوحة الإدارة', 'Admin'),
      };
    }
    return {
      reply: tr(
        'قسم الإدارة مخصص فقط لرئيس التطبيق ومساعديه، ولكن يمكنك الإبلاغ عن أي حساب من ملفه الشخصي ليصل للمدير فوراً.',
        'The Admin panel is restricted to the App Director and assistants, though you can report any account from their profile.'
      ),
    };
  }

  // 2. Quick Create / Theme Actions
  if (/(انشر قصه|اضف قصه|نشر قصه|ستوري جديد|story|new story)/.test(norm)) {
    return {
      reply: tr('تم فتح نافذة إضافة قصة جديدة لمدة 24 ساعة.', 'Opened the 24h Story creator.'),
      openCreateKind: 'story',
    };
  }
  if (/(انشر ريلز|اضف ريلز|نشر ريلز|فيديو جديد|new reel|create reel)/.test(norm)) {
    return {
      reply: tr('تم فتح نافذة نشر ريلز جديد.', 'Opened the Reel creator.'),
      openCreateKind: 'reel',
    };
  }
  if (/(انشر منشور|منشور جديد|اضف منشور|اكتب منشور|new post|create post)/.test(norm)) {
    return {
      reply: tr('تم فتح نافذة إنشاء منشور جديد.', 'Opened the Post creator.'),
      openCreateKind: 'post',
    };
  }
  if (/(وضع ليلي|وضع نهاري|دارك|مظهر|ثيم|dark mode|light mode|theme)/.test(norm)) {
    return {
      reply: tr('تم تبديل مظهر التطبيق بين الوضع الفاتح والليلي.', 'Toggled light/dark theme.'),
      toggleDark: true,
    };
  }

  // 3. Identity & Role Check
  if (/(من انا|مكانتي|رتبتي|صلاحيات|موثق|رئيس|مساعد|who am i|my role)/.test(norm)) {
    return {
      reply: tr(
        `${describeUserIdentity(me, 'ar')}\nيمكنني نقلك لأي قسم فوراً؛ فقط قل مثلاً «ادخلني إلى الألعاب» أو «ادخلني إلى التصاميم».`,
        `${describeUserIdentity(me, 'en')}\nI can take you anywhere right away — try "Open Games" or "Open Studio".`
      ),
    };
  }

  // 4. App Specifications & Feature Explanations
  if (/(بصمه|دخول سريع|وجه|passkey|كلمه مرور|password|unlock)/.test(norm)) {
    return {
      reply: tr(
        'الدخول في المرات القادمة يتم ببساطة وبأمان: يظهر حسابك مباشرة وتكتب كلمة مرور الحساب فقط في خانة واحدة ثم تضغط «دخول»، بدون رمز سريع وبدون بصمة.',
        'Returning sign-in is simple and secure: your remembered profile appears right away and you just enter your account password in one field to unlock.'
      ),
      navigateTo: 'profile',
      navigateLabel: tr('الانتقال إلى حسابي', 'Go to Profile'),
    };
  }

  if (/(عرض تقديمي|عروض|شرائح|بوربوينت|اوامر|تصاميم|presentation|slides|studio)/.test(norm)) {
    return {
      reply: tr(
        'مصمم العروض التقديمية يعمل الآن محلياً وفورياً بدون أي خادم خارجي: اختر «عرض تقديمي» في قسم التصاميم واكتب العنوان وعدد الشرائح (حتى 20 شريحة) مع نقاطك الاختيارية ليُنشأ فوراً، ثم استخدم شريط الأوامر لكتابة أي تعديل مثل: «ضيف لي كذا وكذا للشريحة» أو «أضف شريحة عن...» أو «غيّر الخلفية إلى أزرق»، وبعدها صدّر العرض كملف PDF أو Word.',
        'The Presentation Studio works right on your device: choose Presentation in Studio, enter your title and up to 20 slides, edit via commands, and export to PDF, Word, PNG, or WebM.'
      ),
      navigateTo: 'studio',
      navigateLabel: tr('فتح استوديو التصاميم', 'Open Studio'),
    };
  }

  if (/(ستريك|سناب|كاميرا|streak|snap)/.test(norm)) {
    return {
      reply: tr(
        'يعمل نظام الستريك داخل الدردشة: افتح أي محادثة واضغط زر «ستريك» البرتقالي لالتقاط صورة يومية وإرسالها (+1 ستريك)، ومع استمرار التبادل اليومي يرتفع عداد الأيام المتتالية ونقاط السناب في حسابك.',
        'Snap Streaks work inside Chats: open any chat, tap the orange Streak button to send a daily snap (+1 streak), and build consecutive days with your friends.'
      ),
      navigateTo: 'chats',
      navigateLabel: tr('فتح الدردشة', 'Open Chats'),
    };
  }

  if (/(شطرنج|العاب|1v1|chess|games)/.test(norm)) {
    return {
      reply: tr(
        'ساحة الشطرنج في قسم «الألعاب» تتيح لك اللعب 1 ضد 1 أونلاين مع مكالمة صوتية مباشرة أو ضد الكمبيوتر، مع مسابقات أسبوعية للمراكز الثلاثة الأولى ولوحة صدارة.',
        'The Chess Arena lets you play 1v1 online with live voice chat or vs AI, with weekly contests and leaderboards.'
      ),
      navigateTo: 'games',
      navigateLabel: tr('دخول الألعاب', 'Open Games'),
    };
  }

  if (/(نسخه احتياطيه|استعاده|حفظ الحساب|backup|restore)/.test(norm)) {
    return {
      reply: tr(
        'من صفحة «حسابي» اضغط «تنزيل نسخة حسابي» لحفظ ملف بياناتك ومنشوراتك ومحادثاتك بأمان على جهازك، ويمكنك استعادتها لاحقاً في أي وقت.',
        'From Profile, tap "Download account backup" to save your account, posts, and chats safely to your device and restore anytime.'
      ),
      navigateTo: 'profile',
      navigateLabel: tr('الانتقال إلى حسابي', 'Go to Profile'),
    };
  }

  if (/(مقارنه|فرق|انستغرام|واتساب|سناب شات|كانفا|compare|difference)/.test(norm)) {
    return {
      reply: tr(
        'يجمع تطبيق inwhatgrap في مكان واحد: منشورات وريلز وقصص مثل إنستغرام + دردشة ومكالمات مجانية مثل واتساب + ستريك وكاميرا يومية مثل سناب شات + استوديو تصاميم وعروض تقديمية بالأوامر وتصدير PDF/Word مثل كانفا + شطرنج أونلاين وأخبار عُمان والابتكارات والتحديات.',
        'inwhatgrap combines posts, reels & stories + free chats & calls + daily Snap streaks + a command-based Design & Slides Studio + 1v1 Chess, Oman News, Innovations, and Challenges.'
      ),
      navigateTo: 'grap-ai',
      navigateLabel: tr('عرض جدول المقارنة', 'View Comparison'),
    };
  }

  if (/(مواصفات|مميزات|اقسام|كيف استخدم|اشرح|معلومات|تطبيق|features|specs|what can)/.test(norm)) {
    return {
      reply: tr(
        `${describeUserIdentity(me, 'ar')}\n\nأهم مواصفات تطبيق inwhatgrap:\n` +
          '1) الرئيسية والريلز والقصص مع تكبير الوسائط.\n' +
          '2) الدردشة والقروبات والمكالمات المجانية وكاميرا الستريك.\n' +
          '3) استوديو التصاميم والعروض التقديمية الفوري بالأوامر حتى 20 شريحة (PDF/Word/فيديو).\n' +
          '4) دخول مبسط بكلمة مرور الحساب فقط عند الرجوع للتطبيق.\n' +
          '5) ساحة الشطرنج 1v1 مع الصوت، بوابة أخبار عُمان، الابتكارات العلمية، والتحديات.\n\n' +
          'اكتب لي اسم أي قسم مثل: «ادخلني إلى الألعاب» لأفتح لك الشاشة فوراً.',
        `${describeUserIdentity(me, 'en')}\n\nTop features in inwhatgrap:\n` +
          '1) Feed, Reels & 24h Stories (with Close Friends & zoom).\n' +
          '2) Private & group chats, free calls, and daily Snap streaks.\n' +
          '3) On-device Design & Slides Studio up to 20 slides (PDF/Word/Video).\n' +
          '4) Quick password-only unlock for remembered profiles.\n' +
          '5) 1v1 Chess with voice, Oman News, Scientific Innovations & Challenges.\n\n' +
          'Type any section like "Open Games" to jump right in.'
      ),
    };
  }

  return {
    reply: tr(
      `فهمت طلبك! ${describeUserIdentity(me, 'ar')}\n` +
        'جرّب أمراً مباشراً مثل:\n' +
        '• «ادخلني إلى الألعاب» أو «ادخلني إلى التصاميم»\n' +
        '• «ادخلني إلى الدردشة» أو «ادخلني إلى أخبار عمان»\n' +
        '• «ما مواصفات التطبيق؟» أو «كيف يعمل الدخول بكلمة المرور؟»',
      `Got it! ${describeUserIdentity(me, 'en')}\n` +
        'Try a quick command like:\n' +
        '• "Open Games" or "Open Studio"\n' +
        '• "Open Chats" or "Open Oman News"\n' +
        '• "What are the app features?" or "How does password unlock work?"'
    ),
  };
}

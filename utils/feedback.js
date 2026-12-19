// After-service feedback: shared text for the Feedback page, the order drawer
// and the customer's feedback page.

export const SOURCE_LABEL = { link: 'Feedback page', app: 'Customer app' };

/** "18 Dec, 3:40 PM" for a server date ("2026-12-18 15:40:00" or ISO). */
export function feedbackWhen(value) {
  if (!value) return '';
  const d = new Date(String(value).includes('T') ? value : String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
}

/** Suggested text for the WhatsApp message (the client can change it before sending to Meta). */
export const FEEDBACK_TEMPLATE_NAME = 'service_feedback';
export const feedbackTemplateBody = (googleUrl) =>
  [
    'Hi {{name}}, thank you for choosing WashDesk Car Wash & Auto Care. We hope you are happy with your car.',
    '',
    'Please leave us a review on Google. It helps us a lot:',
    googleUrl || 'https://maps.google.com/?q=Doha+Qatar',
    '',
    'Please also tell us how we did with the button below, so we can keep getting better.',
  ].join('\n');
export const FEEDBACK_BUTTON_TEXT = 'Rate our service';
// Meta needs an https link: the live dashboard when this one isn't on https (e.g. testing on localhost)
const LIVE_DASHBOARD = 'https://washdesk-demo.vercel.app';
export const feedbackButtonUrl = () => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin.startsWith('https://') ? origin : LIVE_DASHBOARD}/rate/{{feedback}}`;
};

// The customer's feedback page: English and Arabic
export const RATE_TEXT = {
  en: {
    dir: 'ltr',
    switchTo: 'العربية',
    title: (name) => (name ? `Hi ${name}, how did we do?` : 'How did we do?'),
    intro: 'Thank you for visiting WashDesk. Your feedback helps us get better.',
    order: 'Order',
    overall: 'Your overall rating',
    tapStar: 'Tap a star',
    questions: 'A few quick questions (optional)',
    quality: 'Wash quality',
    staff: 'Our staff',
    time: 'Waiting time',
    comment: 'Anything you want to tell us? (optional)',
    commentPlaceholder: 'What did you like? What can we do better?',
    send: 'Send feedback',
    sending: 'Sending…',
    pickStar: 'Please choose 1 to 5 stars.',
    thanks: 'Thank you for your feedback!',
    thanksHigh: 'We are happy you liked it. Would you share it on Google? It helps other customers find us.',
    thanksLow: 'We are sorry it was not perfect. Our team will look into it and may contact you.',
    alreadyRated: 'You already rated this visit. Thank you!',
    google: 'Review us on Google',
    yourRating: 'Your rating',
    invalid: 'This link is not valid any more.',
    offline: 'Could not load the page. Check your internet connection and try again.',
    contact: 'Questions? WhatsApp us on',
    stars: ['Very bad', 'Bad', 'OK', 'Good', 'Excellent'],
  },
  ar: {
    dir: 'rtl',
    switchTo: 'English',
    title: (name) => (name ? `مرحباً ${name}، ما رأيك في خدمتنا؟` : 'ما رأيك في خدمتنا؟'),
    intro: 'شكراً لزيارتك واش ديسك. رأيك يساعدنا على التحسن.',
    order: 'الطلب',
    overall: 'تقييمك العام',
    tapStar: 'اضغط على نجمة',
    questions: 'أسئلة سريعة (اختياري)',
    quality: 'جودة الغسيل',
    staff: 'فريق العمل',
    time: 'وقت الانتظار',
    comment: 'هل تريد أن تخبرنا بشيء؟ (اختياري)',
    commentPlaceholder: 'ما الذي أعجبك؟ وما الذي يمكننا تحسينه؟',
    send: 'إرسال التقييم',
    sending: 'جارٍ الإرسال…',
    pickStar: 'يرجى اختيار من 1 إلى 5 نجوم.',
    thanks: 'شكراً لك على تقييمك!',
    thanksHigh: 'يسعدنا أن الخدمة أعجبتك. هل تشاركنا رأيك على Google؟ هذا يساعد العملاء الآخرين في العثور علينا.',
    thanksLow: 'نأسف لأن التجربة لم تكن مثالية. سيتابع فريقنا الأمر وقد يتواصل معك.',
    alreadyRated: 'لقد قيّمت هذه الزيارة من قبل. شكراً لك!',
    google: 'قيّمنا على Google',
    yourRating: 'تقييمك',
    invalid: 'هذا الرابط لم يعد صالحاً.',
    offline: 'تعذر تحميل الصفحة. تحقق من اتصال الإنترنت وحاول مرة أخرى.',
    contact: 'لديك سؤال؟ راسلنا على واتساب',
    stars: ['سيئ جداً', 'سيئ', 'مقبول', 'جيد', 'ممتاز'],
  },
};

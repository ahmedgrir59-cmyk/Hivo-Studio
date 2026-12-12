/** Presentation-only classification; never controls semantic routing or tool permissions. */
export type TopicIconKey = "calculator" | "hospital" | "health" | "design" | "testing" | "debug" | "data" | "website" | "database" | "education" | "store" | "security" | "mobile" | "robot" | "code" | "project" | "chat" | "terminal" | "branch" | "plan" | "docs" | "game" | "finance" | "media" | "server" | "mail" | "search";
export function topicIconKey(value: string, kind: "project" | "chat" = "project"): TopicIconKey {
  const name = value.toLowerCase();
  if (/calculat|آلة.?حاسب|حاسب[هة]|كالكولي/.test(name)) return "calculator";
  if (/hospital|clinic|medical|patient|مستشف|عياد|مرضى|مريض/.test(name)) return "hospital";
  if (/health|wellness|صحة|رعاية/.test(name)) return "health";
  if (/bug|fix|error|repair|debug|إصلاح|صلح|أخطاء|خطأ/.test(name)) return "debug";
  if (/test|verify|اختبار|تحقق/.test(name)) return "testing";
  if (/design|interface|front.?end|\bui\b|واجهة|تصميم|ألوان/.test(name)) return "design";
  if (/database|\bsql\b|قاعدة.?بيانات/.test(name)) return "database";
  if (/security|auth|حماية|أمان|مصادقة/.test(name)) return "security";
  if (/school|learn|educat|student|مدرسة|تعليم|طلاب|مذكرة/.test(name)) return "education";
  if (/shop|store|ecommerce|متجر|تجارة|تسوق/.test(name)) return "store";
  if (/mobile|android|iphone|تطبيق.?هاتف|موبايل/.test(name)) return "mobile";
  if (/\b(git|github|commit|merge|branch|pull request)\b|فرع|دمج/.test(name)) return "branch";
  if (/terminal|shell|bash|powershell|command line|cmd\b|سطر الأوامر|ترمنال/.test(name)) return "terminal";
  if (/server|deploy|docker|devops|cloud|hosting|سيرفر|نشر|استضافة/.test(name)) return "server";
  if (/e-?mail|inbox|newsletter|ايميل|إيميل|بريد/.test(name)) return "mail";
  if (/payment|invoice|budget|finance|price|money|accounting|فاتورة|ميزانية|مدفوعات|أسعار|محاسبة|فلوس/.test(name)) return "finance";
  if (/game|unity|godot|لعبة|ألعاب/.test(name)) return "game";
  if (/image|photo|video|logo|icon|illustration|صورة|صور|فيديو|لوجو|شعار/.test(name)) return "media";
  if (/document|readme|\bdocs?\b|report|essay|article|write|summar|translat|مستند|تقرير|مقال|لخص|ترجم|اكتب/.test(name)) return "docs";
  if (/\bplan\b|roadmap|strategy|idea|brainstorm|خطة|فكرة|استراتيجية/.test(name)) return "plan";
  if (/\bsearch\b|research|find out|look up|ابحث|بحث/.test(name)) return "search";
  if (/agent|automation|\bai\b|ذكاء.?اصطناعي|وكيل|أتمتة/.test(name)) return "robot";
  if (/analytics|data|chart|statistics|بيانات|تحليل|إحصاء/.test(name)) return "data";
  if (/web|site|landing|موقع|صفحة/.test(name)) return "website";
  if (/python|react|typescript|code|coding|برمج|كود/.test(name)) return "code";
  return kind;
}

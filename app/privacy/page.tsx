import type { Metadata } from "next";

import {
  StaticPageShell,
  StaticSection,
} from "@/components/site/static-page-shell";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description:
    "سياسة خصوصية منصة تمكين وكيفية استخدام بيانات الطلاب والمدرسين لتشغيل الحسابات والكورسات وأكواد التفعيل.",
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyPage() {
  return (
    <StaticPageShell
      eyebrow="الخصوصية"
      title="سياسة الخصوصية"
      intro="بنستخدم بيانات الطلاب والمدرسين لتشغيل الحسابات والكورسات وتقديم الدعم داخل المنصة."
    >
      <StaticSection title="البيانات التي نجمعها">
        <p>
          الاسم، رقم الهاتف، البريد الإلكتروني، بيانات المرحلة الدراسية،
          والبيانات اللازمة لتفعيل الاشتراكات ومتابعتها.
        </p>
      </StaticSection>
      <StaticSection title="استخدام البيانات">
        <p>
          نستخدم البيانات لتسجيل الدخول، تفعيل الكورسات، متابعة الاشتراكات،
          تحسين الخدمة، والتواصل بخصوص الدعم أو التحديثات المهمة.
        </p>
      </StaticSection>
      <StaticSection title="مساعد تمكين">
        <p>
          عند إرسال سؤال للمساعد، نستخدم نص السؤال والسياق المطلوب للرد، مثل نوع
          الصفحة والكورس أو الحصة وحالة مشغّل الفيديو. ترسل المنصة البيانات
          اللازمة للإجابة إلى Cloudflare Workers AI. اكتب أكواد التفعيل في نموذج
          التفعيل المخصص واحتفظ بكلمة مرورك وبيانات الدفع.
        </p>
      </StaticSection>
      <StaticSection title="حماية البيانات">
        <p>
          الوصول للبيانات مقيد حسب الدور داخل المنصة، ويتم تسجيل الأخطاء التقنية
          بغرض الإصلاح والمتابعة.
        </p>
      </StaticSection>
    </StaticPageShell>
  );
}

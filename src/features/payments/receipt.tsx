import "server-only";
import { Document, Font, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { getTranslations } from "next-intl/server";
import path from "node:path";
import { receiptLabel } from "@/lib/counters";
import { formatDate } from "@/lib/dates";
import { formatMoney, gstInside, splitGst } from "@/lib/money";
import type { Gym } from "@/lib/tenant";
import type { PaymentDetail } from "./service";

const font = (name: string) => path.join(process.cwd(), "src/assets/fonts", name);
for (const family of ["NotoSans", "NotoSansDevanagari"]) {
  Font.register({ family, fonts: [{ src: font(`${family}-Regular.ttf`) }, { src: font(`${family}-Bold.ttf`), fontWeight: "bold" }] });
}
Font.registerHyphenationCallback((word) => [word]);

const s = StyleSheet.create({
  page: { padding: 32, fontFamily: ["NotoSans", "NotoSansDevanagari"], fontSize: 9.5, color: "#1c2130" },
  head: { flexDirection: "row", gap: 12, borderBottomWidth: 1, borderColor: "#c9ced8", paddingBottom: 12, marginBottom: 12 },
  logo: { width: 48, height: 48, objectFit: "contain" },
  gym: { fontSize: 15, fontWeight: "bold" },
  muted: { color: "#555e70" },
  title: { fontSize: 12, fontWeight: "bold", marginBottom: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  line: { borderTopWidth: 1, borderColor: "#dde1e8", marginVertical: 6 },
  big: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#eef1f7", padding: 8, marginVertical: 8, fontSize: 12, fontWeight: "bold" },
  stamp: { position: "absolute", top: 230, left: 90, fontSize: 80, fontWeight: "bold", color: "#c62828", opacity: 0.25, transform: "rotate(-25deg)" },
});

export async function renderReceipt(gym: Gym, p: PaymentDetail, logo: Buffer | null) {
  const t = await getTranslations("receipt");
  const m = await getTranslations("methods");
  const row = (label: string, value: string) => <View style={s.row} key={label}><Text style={s.muted}>{label}</Text><Text>{value}</Text></View>;
  // The rate was copied at the time of sale, so turning GST on or off later does not change old receipts.
  const gst = p.gst_rate_bp > 0 ? gstInside(p.amount, p.gst_rate_bp) : 0;
  const { cgst, sgst } = splitGst(gst);
  const half = p.gst_rate_bp / 200;
  return renderToBuffer(
    <Document title={`${t("title")} ${receiptLabel(p.receipt_period, p.receipt_no)}`}>
      <Page size="A5" style={s.page}>
        <View style={s.head}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- PDF image, not HTML */}
          {logo && <Image src={{ data: logo, format: "jpg" }} style={s.logo} />}
          <View style={{ flex: 1 }}>
            <Text style={s.gym}>{gym.name}</Text>
            <Text style={s.muted}>{`${gym.address}, ${gym.city}, ${gym.state} ${gym.pincode}`}</Text>
            <Text style={s.muted}>{t("phoneLine", { phone: gym.phone })}</Text>
            {p.gst_rate_bp > 0 && gym.gstin && <Text style={s.muted}>{t("gstin", { gstin: gym.gstin })}</Text>}
          </View>
        </View>
        <Text style={s.title}>{t("title")}</Text>
        {row(t("number"), receiptLabel(p.receipt_period, p.receipt_no))}
        {row(t("date"), formatDate(p.paid_on))}
        {row(t("member"), `${p.member_name} (${p.member_code})`)}
        {row(t("phone"), p.member_phone)}
        <View style={s.line} />
        {row(t("plan"), p.plan_name)}
        {row(t("period"), `${formatDate(p.start_date)} – ${formatDate(p.end_date)}`)}
        {row(t("price"), formatMoney(p.price))}
        {p.joining_fee > 0 && row(t("joiningFee"), formatMoney(p.joining_fee))}
        {p.discount > 0 && row(t("discount"), `– ${formatMoney(p.discount)}`)}
        {row(t("total"), formatMoney(p.membership_total))}
        {p.opening_paid > 0 && row(t("paidEarlier"), formatMoney(p.opening_paid))}
        <View style={s.big}><Text>{t("received")}</Text><Text>{formatMoney(p.amount)}</Text></View>
        {gst > 0 && [
          row(t("taxable"), formatMoney(p.amount - gst)),
          row(t("cgst", { rate: half }), formatMoney(cgst)),
          row(t("sgst", { rate: half }), formatMoney(sgst)),
          <Text key="note" style={s.muted}>{t("gstNote")}</Text>,
          <View key="line" style={s.line} />,
        ]}
        {row(t("method"), m(p.method))}
        {p.reference_no && row(t("reference"), p.reference_no)}
        {row(t("balance"), formatMoney(p.balance_after))}
        {p.refunded > 0 && row(t("refunded"), formatMoney(p.refunded))}
        {row(t("collectedBy"), p.collected_by)}
        <Text style={[s.muted, { marginTop: 14, textAlign: "center" }]}>{t("footer")}</Text>
        {p.voided && <Text style={s.stamp}>{t("voided")}</Text>}
      </Page>
    </Document>,
  );
}

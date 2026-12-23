import { PhoneIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import type { ReactNode } from "react";
import { ActionButton } from "@/components/shared/action-button";
import { MemberAvatar, StatusBadge } from "@/components/shared/member-bits";
import { Button } from "@/components/ui/button";
import { listAttendance } from "@/features/attendance/service";
import { ArchiveMember, PrintButton } from "@/features/members/components";
import { restoreMemberAction } from "@/features/members/actions";
import { getMemberRecord, memberOverview } from "@/features/members/service";
import { CancelMembership } from "@/features/memberships/components";
import { memberMemberships } from "@/features/memberships/service";
import { CollectPayment } from "@/features/payments/components";
import { listPayments } from "@/features/payments/service";
import { AddFollowUp } from "@/features/renewals/components";
import { memberFollowUps } from "@/features/renewals/service";
import { receiptLabel } from "@/lib/counters";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { readPage } from "@/lib/session";
import { id as uuid } from "@/lib/validation";

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="no-print rounded-xl border bg-card">
      <div className="flex min-h-12 items-center justify-between gap-2 border-b px-4 py-1"><h2 className="font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className="p-4 text-sm text-muted-foreground">{children}</p>;

export default async function MemberPage({ params }: PageProps<"/members/[id]">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const data = await readPage("members.view", async (ctx) => {
    const member = await getMemberRecord(ctx, id);
    if (!member) return null;
    return {
      member, today: ctx.today, role: ctx.actor.role, overview: await memberOverview(ctx, id), memberships: await memberMemberships(ctx, id),
      payments: await listPayments(ctx, { q: member.code, method: null, type: null, from: null, to: null, page: 1 }),
      visits: await listAttendance(ctx, { q: "", from: null, to: null, kind: null, memberId: id, page: 1 }), followUps: await memberFollowUps(ctx, id),
    };
  });
  if (!data) notFound();
  const { member, overview, memberships, today, role } = data;
  const [t, s, p, c, r, g] = await Promise.all([getTranslations("members"), getTranslations("sale"), getTranslations("payments"), getTranslations("common"), getTranslations("renewals"), getTranslations("attendance")]);
  const m = await getTranslations("methods");
  const qr = await QRCode.toDataURL(member.qrToken, { margin: 1, width: 360 });
  const payments = data.payments.rows.filter((x) => x.member_id === id);
  const archived = member.archivedAt !== null;
  const firstDue = [...memberships].reverse().find((x) => x.due > 0);
  const details: [string, string | null][] = [
    [t("joinedOn"), formatDate(member.joinedOn)], [t("gender"), member.gender && t(member.gender)], [t("dob"), member.dateOfBirth && formatDate(member.dateOfBirth)],
    [t("email"), member.email], [t("address"), member.address], [t("emergencyName"), member.emergencyName], [t("emergencyPhone"), member.emergencyPhone], [t("notes"), member.notes],
  ];
  return (
    <div className="grid gap-4">
      <header className="no-print grid gap-4 rounded-xl border bg-card p-4">
        <div className="flex items-center gap-4">
          <MemberAvatar id={member.id} name={member.name} hasPhoto={member.photoId !== null} className="size-20 text-xl" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold">{member.name}</h1>
            <p className="text-sm text-muted-foreground">{member.code} · {member.phone}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <StatusBadge status={archived ? "archived" : overview.status} />
              {overview.end_date && <span className="text-sm">{overview.status === "expired" ? t("endedOn", { date: formatDate(overview.end_date) }) : overview.status === "upcoming" ? t("startsOn", { date: formatDate(overview.start_date) }) : t("validTill", { date: formatDate(overview.end_date) })}</span>}
              <span className={overview.due > 0 ? "text-sm font-semibold text-destructive" : "text-sm text-muted-foreground"}>{overview.due > 0 ? t("due", { amount: formatMoney(overview.due) }) : t("noDues")}</span>
            </div>
          </div>
        </div>
        {archived ? (
          <div className="flex flex-wrap items-center gap-2"><p className="text-sm">{t("archivedNote")}</p>{can(role, "members.archive") && <ActionButton action={restoreMemberAction} input={{ id }} success={t("restoredDone")}>{t("restore")}</ActionButton>}</div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href={`/members/${id}/renew`}>{memberships.length ? s("renew") : s("sell")}</Link></Button>
            {firstDue && <CollectPayment membershipId={firstDue.id} due={firstDue.due} today={today} />}
            <Button variant="outline" asChild><a href={`tel:+91${member.phone}`}><PhoneIcon />{c("call")}</a></Button>
            <Button variant="outline" asChild><Link href={`/members/${id}/edit`}>{c("edit")}</Link></Button>
            {can(role, "members.archive") && <ArchiveMember id={id} />}
          </div>
        )}
      </header>

      <Section title={t("memberships")}>
        {memberships.length === 0 ? <Empty>{t("noMemberships")}</Empty> : (
          <ul className="divide-y">
            {memberships.map((x) => (
              <li key={x.id} className="grid gap-1 p-4">
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{x.plan_name}</span><StatusBadge status={x.status} /></div>
                <p className="text-sm text-muted-foreground">{formatDate(x.start_date)} – {formatDate(x.end_date)}{x.source === "import" && ` · ${t("imported")}`}</p>
                <p className="text-sm">{formatMoney(x.total)}{x.due > 0 && <span className="font-medium text-destructive"> · {t("due", { amount: formatMoney(x.due) })}{x.due_date && ` · ${r("dueOn", { date: formatDate(x.due_date) })}`}</span>}</p>
                {x.cancel_reason && <p className="text-sm text-muted-foreground">{c("reason")}: {x.cancel_reason}</p>}
                {!archived && x.status !== "cancelled" && x.status !== "expired" && can(role, "memberships.cancel") && <div className="-ml-2.5"><CancelMembership membershipId={x.id} /></div>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("payments")} action={data.payments.total > payments.length && <Button variant="link" asChild><Link href={`/payments?q=${member.code}`}>{t("seeAll")}</Link></Button>}>
        {payments.length === 0 ? <Empty>{t("noPayments")}</Empty> : (
          <ul className="divide-y">
            {payments.map((x) => (
              <li key={x.id}>
                <Link href={`/payments/${x.original_id}`} className="flex items-center justify-between gap-2 p-4 hover:bg-accent">
                  <span><span className="block font-medium">{x.type === "payment" ? receiptLabel(x.receipt_period, x.receipt_no) : `${p(x.type)} · ${receiptLabel(x.receipt_period, x.receipt_no)}`}</span><span className="text-sm text-muted-foreground">{formatDate(x.paid_on)} · {m(x.method)}{x.is_voided && ` · ${p("voided")}`}</span></span>
                  <span className={x.type !== "payment" ? "text-destructive" : x.is_voided ? "text-muted-foreground line-through" : "font-medium"}>{x.type !== "payment" && "– "}{formatMoney(x.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("attendance")} action={data.visits.total > data.visits.rows.length && <Button variant="link" asChild><Link href={`/attendance?q=${member.code}`}>{t("seeAll")}</Link></Button>}>
        {data.visits.rows.length === 0 ? <Empty>{t("noAttendance")}</Empty> : (
          <ul className="divide-y">
            {data.visits.rows.map((x) => <li key={x.id} className="flex justify-between gap-2 px-4 py-3 text-sm"><span>{formatDateTime(x.checked_in_at)}</span><span className="text-muted-foreground">{x.override_reason ? `${g("override")}: ${x.override_reason}` : g(x.method)}</span></li>)}
          </ul>
        )}
      </Section>

      <Section title={t("followUps")} action={!archived && <AddFollowUp memberId={id} name={member.name} today={today} />}>
        {data.followUps.length === 0 ? <Empty>{r("noFollowUps")}</Empty> : (
          <ul className="divide-y">
            {data.followUps.map((x) => <li key={x.id} className="grid gap-0.5 px-4 py-3 text-sm"><span>{x.note}</span><span className="text-muted-foreground">{formatDateTime(x.created_at)}{x.by_name && ` · ${x.by_name}`}{x.next_follow_up_on && ` · ${r("nextOn", { date: formatDate(x.next_follow_up_on) })}`}</span></li>)}
          </ul>
        )}
      </Section>

      <Section title={t("details")}>
        <dl className="grid gap-3 p-4 text-sm md:grid-cols-2">{details.map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="whitespace-pre-line">{value || "–"}</dd></div>)}</dl>
      </Section>

      <section className="grid justify-items-center gap-3 rounded-xl border bg-card p-4 text-center">
        <h2 className="font-semibold">{t("qr")}</h2>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt={t("qr")} width={180} height={180} />
        <p className="font-medium">{member.name} · {member.code}</p>
        <p className="no-print text-sm text-muted-foreground">{t("qrHint")}</p>
        <PrintButton>{t("print")}</PrintButton>
      </section>
    </div>
  );
}

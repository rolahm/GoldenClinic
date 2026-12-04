import { Clock, Package, Pencil, Plus, Sparkles, Stethoscope, Trash2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { getActor } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { canManageCatalog } from "@/lib/permissions";
import { Card, DeptBadge, Forbidden, PageHeader } from "@/components/bits";
import { Sheet } from "@/components/sheet";
import { btn, controlClass, iconButtonClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { deletePackageAction, deleteServiceAction, packageAction, serviceAction } from "@/server/actions";
import { listCatalog } from "@/server/catalog";

export const instant = false;

type Catalog = Awaited<ReturnType<typeof listCatalog>>;
type Service = Catalog["services"][number];
type Pack = Catalog["packages"][number];

export default async function CatalogPage() {
  const actor = await getActor();
  const t = await getTranslations("common");
  if (!canManageCatalog(actor)) return <Forbidden message={t("forbidden")} />;
  const locale = await getLocale();
  const catalog = await listCatalog(actor);
  const price = (minor: number) => formatMoney(minor, actor.currency, locale);
  const active = catalog.services.filter((service) => service.active);

  return (
    <>
      <PageHeader title={t("catalog")}>
        <Sheet
          title={t("newPackage")}
          triggerClassName={btn("ghost")}
          trigger={
            <>
              <Package className="size-4" aria-hidden />
              {t("newPackage")}
            </>
          }
        >
          <PackageForm services={active} />
        </Sheet>
        <Sheet
          title={t("newService")}
          triggerClassName={btn("primary")}
          trigger={
            <>
              <Plus className="size-4" aria-hidden />
              {t("newService")}
            </>
          }
        >
          <ServiceForm />
        </Sheet>
      </PageHeader>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {(["dental", "aesthetic"] as const).map((kind) => {
          const list = catalog.services.filter((service) => service.departmentKind === kind);
          return (
            <Card
              key={kind}
              title={`${t("services")} · ${t(kind)}`}
              icon={kind === "dental" ? <Stethoscope aria-hidden /> : <Sparkles aria-hidden />}
            >
              {list.length === 0 ? <p className="text-sm text-muted">{t("empty")}</p> : null}
              <ul className="divide-y divide-line">
                {list.map((service) => (
                  <li key={service.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className={`min-w-0 flex-1 ${service.active ? "" : "opacity-60"}`}>
                      <p className="truncate font-semibold">{service.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="size-3.5" aria-hidden />
                          {t("minutes", { count: service.durationMinutes })}
                        </span>
                        {service.active ? null : (
                          <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold">{t("inactive")}</span>
                        )}
                      </p>
                    </div>
                    <p className="tabular shrink-0 font-semibold">{price(service.priceMinor)}</p>
                    <Sheet
                      title={t("edit")}
                      description={service.name}
                      triggerLabel={`${t("edit")} ${service.name}`}
                      triggerClassName={iconButtonClass}
                      trigger={<Pencil className="size-4" aria-hidden />}
                    >
                      <div className="grid gap-5">
                        <ServiceForm service={service} />
                        <RemoveForm action={deleteServiceAction} name="serviceId" id={service.id} />
                      </div>
                    </Sheet>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>

      <Card title={t("packages")} icon={<Package aria-hidden />}>
        {catalog.packages.length === 0 ? <p className="text-sm text-muted">{t("empty")}</p> : null}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.packages.map((pack) => (
            <li
              key={pack.id}
              className={`rounded-2xl border border-line bg-linear-to-b from-card to-gold-soft/40 p-4 ${pack.active ? "" : "opacity-70"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 font-semibold">{pack.name}</p>
                <div className="flex shrink-0 items-center gap-2">
                  {pack.active ? null : (
                    <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold">{t("inactive")}</span>
                  )}
                  <DeptBadge kind={pack.departmentKind} label={t(pack.departmentKind)} />
                  <Sheet
                    title={t("edit")}
                    description={pack.name}
                    triggerLabel={`${t("edit")} ${pack.name}`}
                    triggerClassName={iconButtonClass}
                    trigger={<Pencil className="size-4" aria-hidden />}
                  >
                    <div className="grid gap-5">
                      <PackageForm services={catalog.services} pack={pack} />
                      <RemoveForm action={deletePackageAction} name="packageId" id={pack.id} />
                    </div>
                  </Sheet>
                </div>
              </div>
              <p className="tabular mt-4 text-2xl leading-tight font-semibold">{price(pack.priceMinor)}</p>
              <p className="mt-1 text-sm text-muted">
                <span className="tabular font-semibold text-foreground">{pack.sessionCount}</span> {t("sessionsLabel")}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

async function ServiceForm({ service }: { service?: Service }) {
  const t = await getTranslations("common");
  return (
    <ActionForm action={serviceAction} className="grid gap-4 sm:grid-cols-2">
      {service ? <input type="hidden" name="serviceId" value={service.id} /> : null}
      <Field label={t("name")} className="sm:col-span-2">
        <input className={controlClass} name="name" defaultValue={service?.name} required />
      </Field>
      <Field label={t("department")} className="sm:col-span-2">
        <select className={controlClass} name="departmentKind" defaultValue={service?.departmentKind ?? "dental"}>
          <option value="dental">{t("dental")}</option>
          <option value="aesthetic">{t("aesthetic")}</option>
        </select>
      </Field>
      <Field label={t("duration")}>
        <input
          className={controlClass}
          name="durationMinutes"
          type="number"
          min={5}
          dir="ltr"
          defaultValue={service?.durationMinutes ?? 30}
        />
      </Field>
      <Field label={t("price")}>
        <input
          className={controlClass}
          name="price"
          inputMode="decimal"
          dir="ltr"
          defaultValue={service ? (service.priceMinor / 100).toFixed(2) : undefined}
          required
        />
      </Field>
      <label className="flex items-center gap-2.5 text-sm font-medium sm:col-span-2">
        <input type="checkbox" name="active" value="on" defaultChecked={service?.active ?? true} />
        {t("active")}
      </label>
      <div className="sm:col-span-2">
        <SubmitButton label={service ? t("save") : t("add")} pendingLabel={t("saving")} className="w-full sm:w-auto" />
      </div>
    </ActionForm>
  );
}

async function PackageForm({ services, pack }: { services: Service[]; pack?: Pack }) {
  const t = await getTranslations("common");
  return (
    <ActionForm action={packageAction} className="grid gap-4 sm:grid-cols-2">
      {pack ? <input type="hidden" name="packageId" value={pack.id} /> : null}
      <Field label={t("name")} className="sm:col-span-2">
        <input className={controlClass} name="name" defaultValue={pack?.name} required />
      </Field>
      <Field label={t("service")} className="sm:col-span-2">
        {/* Sessions already bought count against this service, so it is fixed once the package exists. */}
        <select className={controlClass} name="serviceId" defaultValue={pack?.serviceId} disabled={Boolean(pack)} required>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name} · {t(service.departmentKind)}
            </option>
          ))}
        </select>
        {pack ? <input type="hidden" name="serviceId" value={pack.serviceId} /> : null}
      </Field>
      <Field label={t("sessionCount")}>
        <input
          className={controlClass}
          name="sessionCount"
          type="number"
          min={1}
          defaultValue={pack?.sessionCount ?? 10}
          dir="ltr"
        />
      </Field>
      <Field label={t("price")}>
        <input
          className={controlClass}
          name="price"
          inputMode="decimal"
          dir="ltr"
          defaultValue={pack ? (pack.priceMinor / 100).toFixed(2) : undefined}
          required
        />
      </Field>
      {pack ? (
        <label className="flex items-center gap-2.5 text-sm font-medium sm:col-span-2">
          <input type="checkbox" name="active" value="on" defaultChecked={pack.active} />
          {t("active")}
        </label>
      ) : null}
      <div className="sm:col-span-2">
        <SubmitButton label={pack ? t("save") : t("add")} pendingLabel={t("saving")} className="w-full sm:w-auto" />
      </div>
    </ActionForm>
  );
}

/** Delete, for an entry that was never used. One in use is refused with a hint to switch it off instead. */
async function RemoveForm({
  action,
  name,
  id,
}: {
  action: typeof deleteServiceAction;
  name: "serviceId" | "packageId";
  id: string;
}) {
  const t = await getTranslations("common");
  return (
    <ActionForm action={action} className="grid gap-2 border-t border-line pt-4">
      <input type="hidden" name={name} value={id} />
      <p className="text-xs text-muted">{t("deleteHint")}</p>
      <div>
        <SubmitButton
          label={t("delete")}
          pendingLabel={t("saving")}
          tone="danger"
          size="sm"
          icon={<Trash2 className="size-3.5" aria-hidden />}
        />
      </div>
    </ActionForm>
  );
}

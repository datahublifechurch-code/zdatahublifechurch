import { redirect } from "next/navigation";
import Link from "next/link";
import { Church, MapPin, Users, ChevronRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewMember } from "@/lib/auth/rbac";
import { getChurches, getCountries } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Surface } from "@/components/ui/surface";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function CampusesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!canViewMember(user.role_key)) redirect("/dashboard");

  const [churches, countries] = await Promise.all([getChurches(), getCountries()]);

  // Group churches by country → city for a clean hierarchy view.
  const byCountry = new Map<string, typeof churches>();
  for (const ch of churches) {
    const key = ch.country_name ?? "Unknown";
    const list = byCountry.get(key) ?? [];
    list.push(ch);
    byCountry.set(key, list);
  }

  return (
    <>
      <PageHeader
        title="Campuses"
        description={`${churches.length} churches across ${countries.length} ${countries.length === 1 ? "country" : "countries"}`}
      />

      <div className="space-y-6">
        {[...byCountry.entries()].map(([country, list]) => {
          const totalMembers = list.reduce((s, c) => s + (c.member_count ?? 0), 0);
          return (
            <div key={country}>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{country}</h2>
                <Badge variant="muted">{list.length} campuses · {totalMembers.toLocaleString()} members</Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((ch) => (
                  <Link key={ch.id} href={`/campuses/${ch.id}`}>
                    <Surface className="h-full p-4 transition-all hover:-translate-y-0.5 hover:shadow-md">
                      <div className="flex items-start justify-between">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary">
                          <Church className="h-5 w-5" />
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <h3 className="mt-3 font-semibold leading-tight">{ch.name}</h3>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" />
                        {ch.city_name}, {ch.province_name}
                      </div>
                      <div className="mt-3 flex items-center gap-4 border-t border-border pt-3 text-xs">
                        <span className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="font-semibold text-foreground">{ch.member_count}</span> members
                        </span>
                        {ch.pastor_name && (
                          <span className="truncate text-muted-foreground">{ch.pastor_name}</span>
                        )}
                      </div>
                    </Surface>
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

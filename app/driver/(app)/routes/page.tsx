import { RoutesEditor } from "@/components/driver/RoutesEditor";
import { PageTitle } from "@/components/ui";
import { requireDriver } from "@/lib/auth";
import { getDriverFull, routesForClient } from "@/lib/driver-data";

export const metadata = { title: "My routes" };

export default async function DriverRoutes() {
  const user = await requireDriver();
  const p = await getDriverFull(user.id);
  return (
    <div className="max-w-2xl">
      <PageTitle title="My routes" sub="Passengers going your way are matched to you first: pickup and drop-off within 2 km of your route, in your direction, on your days and hours." />
      <RoutesEditor routes={routesForClient(p)} cityId={user.cityId} acceptAnywhere={p.acceptAnywhere} />
    </div>
  );
}

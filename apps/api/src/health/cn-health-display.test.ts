import { describe, expect, it, vi } from "vitest";
import { HealthMetric } from "@prisma/client";
import { HealthService } from "./health.service";
import { HealthController } from "./health.controller";
import { sayRingIosHealthDisplayOrClosed } from "@saydian/app-contracts";
describe("CN read-only display scope", () => {
 it.each(["android", "ios", "harmony"])("uses independent CN flags on %s before pagination", async platform => {
  const value=sayRingIosHealthDisplayOrClosed();value.metrics.hrv=true;
  const list=vi.fn(); const cnReadOnlyHealth=vi.fn(async()=>value); const ring=vi.fn();
  await new HealthController({list} as any,{cnReadOnlyHealth,sayRingIosReadOnlyHealth:ring} as any).list({id:"owner"} as any,"hrv","50","cursor","saydian-app-cn",platform);
  expect(list).toHaveBeenCalledExactlyOnceWith("owner","hrv",50,"cursor",["sleep","steps","distance","calories","hrv"]);expect(ring).not.toHaveBeenCalled();
 });
});

describe("CN W8-Ultra-R history", () => {
  it.each([undefined, "blood_pressure"])("restricts %s to the authenticated owner and W8 history before paging", async metric => {
    const findMany = vi.fn(async (_args: unknown) => []);
    const service = new HealthService({ healthRecord: { findMany } } as any);
    const config = sayRingIosHealthDisplayOrClosed();
    const controller = new HealthController(service, { cnReadOnlyHealth: async () => config } as any);
    const before = "2026-12-20T08:00:00.000Z";
    const result = await controller.list({ id: "owner" } as any, metric, "2", before, "saydian-app-cn", "ios", "1");
    expect(result).toEqual({ items: [], nextCursor: null });
    expect(findMany).toHaveBeenCalledOnce();
    expect(findMany.mock.calls[0]?.[0]).toMatchObject({
      take: 2, orderBy: [{ observedAt: "desc" }, { id: "desc" }],
      where: {
        userId: "owner",
        ...(metric ? { metric: HealthMetric.BLOOD_PRESSURE } : {}),
        AND: expect.arrayContaining([
          { observedAt: { lt: new Date(before) } },
          { OR: [
            { metric: { in: [HealthMetric.SLEEP, HealthMetric.STEPS, HealthMetric.DISTANCE, HealthMetric.CALORIES] } },
            {
              metric: HealthMetric.BLOOD_PRESSURE, sourceModel: "W8-Ultra-R", sourceOrigin: "watch_history",
              sourceMeasurementSource: "wearable", sourceDeviceKey: { not: null },
            },
          ] },
        ]),
      },
    });
    expect(config.metrics).not.toHaveProperty("blood_pressure");
  });

  it("never grants unconditional pressure access via other CN metrics or Say Ring", async () => {
    const list = vi.fn();
    const read = async () => sayRingIosHealthDisplayOrClosed();
    const controller = new HealthController({ list } as any, { cnReadOnlyHealth: read, sayRingIosReadOnlyHealth: read } as any);
    await controller.list({ id: "owner" } as any, "blood_pressure", "5", undefined, "say-ring", "ios");
    await controller.list({ id: "owner" } as any, "steps", "5", undefined, "saydian-app-cn", "android");
    for (const call of list.mock.calls) {
      expect(call.slice(4)).toEqual([["sleep", "steps", "distance", "calories"]]);
    }
  });
});

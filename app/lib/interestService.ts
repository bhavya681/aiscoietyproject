import { createInterestEngine } from "@/app/lib/interestEngine";
import { createMongooseInterestRepository } from "@/app/lib/interestRepository";
import { isPeriodLocked } from "@/app/lib/financialPeriodLocking";

export const interestService = createInterestEngine({
  repository: createMongooseInterestRepository(),
  now: () => new Date(),
  isPeriodLocked,
});

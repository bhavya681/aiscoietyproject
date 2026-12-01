import { createInterestEngine } from "@/app/lib/interestEngine";
import { createMongooseInterestRepository } from "@/app/lib/interestRepository";

export const interestService = createInterestEngine({
  repository: createMongooseInterestRepository(),
  now: () => new Date(),
});

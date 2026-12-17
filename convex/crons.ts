import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
const crons=cronJobs();
crons.interval("deliver request outbox",{minutes:1},internal.delivery.dispatch,{});
export default crons;

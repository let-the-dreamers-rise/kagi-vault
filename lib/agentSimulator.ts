import { ActionName } from "@/lib/types";

export const DEMO_AGENT_ID = "agent-ic3-alpha";
export const DEMO_SEQUENCE: ActionName[] = ["deploy", "access_logs", "export_data"];
export const RUN_INTERVAL_MS = 900;

export const ACTION_CATALOG: Record<
  ActionName,
  {
    label: string;
    service: string;
    summary: string;
  }
> = {
  deploy: {
    label: "Deploy",
    service: "AWS Deployment Gateway",
    summary: "Simulated external service"
  },
  access_logs: {
    label: "Access Logs",
    service: "Production Logs Database",
    summary: "Simulated external service"
  },
  export_data: {
    label: "Export Data",
    service: "Partner Export API",
    summary: "Simulated external service"
  }
};

export function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


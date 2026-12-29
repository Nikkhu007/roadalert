import { ErrorBoundary } from "@/components/ErrorBoundary";
import { RoadAlertApp } from "@/components/RoadAlertApp";

export default function HomePage() {
  return (
    <ErrorBoundary>
      <RoadAlertApp />
    </ErrorBoundary>
  );
}

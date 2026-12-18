/** Composants de base de la charte ERP SGAMI v1. */
export { Button, type ButtonVariant } from "./Button";
export { Badge, type BadgeTone } from "./Badge";
export { Card } from "./Card";
export { KpiCard } from "./KpiCard";
export { SegmentedControl } from "./SegmentedControl";
export { Tabs, type TabItem } from "./Tabs";
export { DataTable, type Column } from "./DataTable";
export { Alert, type AlertTone } from "./Alert";
export { Field, FieldInput, FieldSelect } from "./Field";
export { DemandeForm } from "./DemandeForm";
export { CascadeResult } from "./CascadeResult";
export { ValidationDialog } from "./ValidationDialog";
export { Toaster, notifier } from "./Toaster";
/* Panneaux des écrans Main, Pilotage, Controle. */
export { AlertsPanel } from "./AlertsPanel";
export { PrevisionPanel, type Horizon } from "./PrevisionPanel";
export { DormantPanel, type SeuilDormance } from "./DormantPanel";
export { QualityReport } from "./QualityReport";
/* Panneau assistant (écrans Cascade, Pilotage, Controle). */
export { AssistantChat, creerTour, type TourAssistant } from "./AssistantChat";
export { AssistantPanel } from "./AssistantPanel";

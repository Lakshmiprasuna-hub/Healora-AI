import type { AgentStatus } from '../types';

export interface AgentDefinition {
  agentId: string;
  name: string;
  purpose: string;
  defaultStatus: AgentStatus;
}

export const AI_AGENT_DEFINITIONS: AgentDefinition[] = [
  {
    agentId: 'central-orchestrator',
    name: 'Central AI Orchestrator',
    purpose: 'Receives requests, enforces agent operational state, dispatches tasks to specialized agents, and records execution logs.',
    defaultStatus: 'active',
  },
  {
    agentId: 'patient-registration-agent',
    name: 'Patient Registration Agent',
    purpose: 'Validates patient onboarding details and prepares structured intake summaries.',
    defaultStatus: 'active',
  },
  {
    agentId: 'hospital-discovery-agent',
    name: 'Hospital Discovery Agent',
    purpose: 'Ranks matching hospitals by location, specialty compatibility, and availability.',
    defaultStatus: 'active',
  },
  {
    agentId: 'symptom-navigation-agent',
    name: 'Symptom-to-Specialist Navigation Agent',
    purpose: 'Maps patient-reported concerns to possible medical specialties with strict non-diagnostic safety warnings.',
    defaultStatus: 'active',
  },
  {
    agentId: 'appointment-management-agent',
    name: 'Appointment Management Agent',
    purpose: 'Generates concise administrative summaries and clinician review urgency flags for incoming appointments.',
    defaultStatus: 'active',
  },
  {
    agentId: 'insurance-processing-agent',
    name: 'Insurance Processing Agent',
    purpose: 'Checks submitted policy details against hospital coverage rules and identifies missing fields for staff review.',
    defaultStatus: 'active',
  },
  {
    agentId: 'billing-agent',
    name: 'Billing Agent',
    purpose: 'Explains invoices using verified backend totals, confirmed insurance amounts, and payments received.',
    defaultStatus: 'active',
  },
  {
    agentId: 'patient-assistant-agent',
    name: 'Patient AI Assistant',
    purpose: 'Answers multilingual administrative questions grounded in authorized hospital, appointment, and billing records.',
    defaultStatus: 'active',
  },
  {
    agentId: 'doctor-assistant-agent',
    name: 'Doctor AI Assistant',
    purpose: 'Helps doctors summarize authorized appointments, draft messages, and review schedules.',
    defaultStatus: 'active',
  },
  {
    agentId: 'document-intelligence-agent',
    name: 'Document Intelligence Agent',
    purpose: 'Extracts policy numbers, member IDs, and missing fields from uploaded insurance documents.',
    defaultStatus: 'active',
  },
  {
    agentId: 'analytics-agent',
    name: 'Analytics Agent',
    purpose: 'Synthesizes concise operational insights from real appointment, billing, and utilization records.',
    defaultStatus: 'active',
  },
  {
    agentId: 'notification-agent',
    name: 'Notification Agent',
    purpose: 'Prepares in-app notifications and reports configured email delivery status honestly.',
    defaultStatus: 'active',
  },
];

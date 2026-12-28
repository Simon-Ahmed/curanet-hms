import { supabase } from '../supabase';
import type { OnboardingConfiguration, ValidationIssue } from './types';

export class OnboardingApiError extends Error {
  code: string;
  status: number;
  issues: ValidationIssue[];

  constructor(
    message: string,
    code = 'unexpected_error',
    status = 500,
    issues: ValidationIssue[] = [],
  ) {
    super(message);
    this.name = 'OnboardingApiError';
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

interface FunctionErrorBody {
  error?: {
    code?: string;
    message?: string;
    issues?: ValidationIssue[];
  };
}

async function invoke<T>(
  functionName: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke(functionName, { body });

  if (error) {
    let payload: FunctionErrorBody | null = null;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        payload = (await context.json()) as FunctionErrorBody;
      } catch {
        payload = null;
      }
    }
    throw new OnboardingApiError(
      payload?.error?.message ?? error.message ?? 'The request could not be completed.',
      payload?.error?.code ?? 'function_error',
      context?.status ?? 500,
      payload?.error?.issues ?? [],
    );
  }

  return data as T;
}

export interface RedeemResult {
  onboarding: {
    hospital_id: string;
    hospital_name: string;
    onboarding_id: string;
    status: string;
  };
}

export interface PreviewResult {
  preview: {
    valid: boolean;
    hospital_id: string;
    hospital_name: string;
    masked_email: string;
    expires_at: string;
  };
}

export function previewInvitation(token: string) {
  return invoke<PreviewResult>('redeem-invitation', { token, action: 'preview' });
}

export interface ActivateWithPasswordResult {
  activated: boolean;
  email: string;
  onboarding: {
    hospital_id: string;
    hospital_name: string;
    onboarding_id: string;
    status: string;
  };
}

export function activateInvitationWithPassword(
  token: string,
  email: string,
  password: string,
) {
  return invoke<ActivateWithPasswordResult>('redeem-invitation', {
    token,
    action: 'activate_with_password',
    email,
    password,
  });
}

export function redeemInvitation(token: string) {
  return invoke<RedeemResult>('redeem-invitation', { token, action: 'redeem' });
}

export interface SubmitResult {
  submission: {
    version_id: string;
    version_number: number;
    status: string;
  };
}

export function submitOnboarding(
  hospitalId: string,
  configuration: OnboardingConfiguration,
  summary?: Record<string, unknown>,
) {
  return invoke<SubmitResult>('onboarding-submit', {
    hospitalId,
    configuration,
    summary,
  });
}

export interface ApprovalResult {
  approval: {
    already_approved: boolean;
    hospital_id: string;
    application_id: string;
    amount?: number;
    plan?: string;
  };
  paymentEmail?: {
    status: 'sent' | 'failed' | 'not_configured';
    message?: string | null;
  } | null;
  emailError?: string | null;
  invitation: InvitationIssueResult | null;
  invitationError?: string | null;
}

export interface InvitationIssueResult {
  invitationId: string;
  email: string;
  expiresAt: string;
  deliveryStatus: 'sent' | 'failed' | 'not_configured';
  deliveryMessage: string | null;
  invitationLink: string;
}

export interface AdminInvitationResult {
  invitation: InvitationIssueResult;
}

export interface ConfirmPaymentResult {
  payment: {
    payment_id: string;
    payment_code: string;
    amount: number;
    payment_method: string;
    transaction_id: string | null;
    payment_confirmed_at: string;
  };
  invitation: InvitationIssueResult | null;
  invitationError?: string | null;
}

export function approveApplication(input: {
  applicationId: string;
  inviteEmail?: string;
  paymentInstructions?: string;
}) {
  return invoke<ApprovalResult>('onboarding-admin', {
    action: 'approve_application',
    ...input,
  });
}

export function resendPaymentEmail(input: {
  hospitalId: string;
  email?: string;
  paymentInstructions?: string;
}) {
  return invoke<{ paymentEmail: { status: 'sent' | 'failed' | 'not_configured'; message?: string } }>(
    'onboarding-admin',
    { action: 'resend_payment_email', ...input },
  );
}

export function confirmPaymentAndInvite(input: {
  hospitalId: string;
  email?: string;
  paymentMethod?: string;
  transactionId?: string;
  expiresInDays?: number;
}) {
  return invoke<ConfirmPaymentResult>('onboarding-admin', {
    action: 'confirm_payment_and_invite',
    ...input,
  });
}

export function reviewApplication(input: {
  applicationId: string;
  decision: 'under_review' | 'request_changes' | 'reject';
  reason?: string;
}) {
  return invoke<{ review: { status: string; application_id: string } }>(
    'onboarding-admin',
    { action: 'review_application', ...input },
  );
}

export function createOnboardingInvitation(input: {
  hospitalId: string;
  email?: string;
  expiresInDays?: number;
}) {
  return invoke<AdminInvitationResult>('onboarding-admin', {
    action: 'create_invitation',
    ...input,
  });
}

export function revokeOnboardingInvitation(invitationId: string) {
  return invoke<{ invitation: { invitation_id: string; status: string } }>(
    'onboarding-admin',
    { action: 'revoke_invitation', invitationId },
  );
}

export function reviewOnboardingConfiguration(input: {
  versionId: string;
  decision: 'approve' | 'request_changes' | 'reject';
  reason?: string;
}) {
  return invoke<{
    review: {
      version_id: string;
      version_status: string;
      hospital_onboarding_status: string;
    };
  }>('onboarding-admin', { action: 'review_configuration', ...input });
}

export function activateInstitution(hospitalId: string) {
  return invoke<{
    activation: {
      already_active?: boolean;
      hospital_id: string;
      configuration_version_id: string;
    };
  }>('onboarding-admin', { action: 'activate_institution', hospitalId });
}

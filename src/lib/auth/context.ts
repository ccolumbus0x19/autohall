import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Dealership, Profile, UserContext, UserRole } from "@/types/database";

export async function getOptionalUserContext(): Promise<{
  configured: boolean;
  authenticated: boolean;
  context: UserContext | null;
  membershipMissing: boolean;
  userEmail?: string;
}> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      authenticated: false,
      context: null,
      membershipMissing: false,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      configured: true,
      authenticated: false,
      context: null,
      membershipMissing: false,
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const { data: membership } = await supabase
    .from("dealership_members")
    .select("id, role, dealership_id, dealerships(*)")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .order("joined_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!membership || !membership.dealerships) {
    return {
      configured: true,
      authenticated: true,
      context: null,
      membershipMissing: true,
      userEmail: user.email,
    };
  }

  const dealership = (
    Array.isArray(membership.dealerships)
      ? membership.dealerships[0]
      : membership.dealerships
  ) as Dealership;

  const fallbackProfile: Profile = profile ?? {
    id: user.id,
    email: user.email ?? "",
    full_name: (user.user_metadata?.full_name as string) ?? user.email ?? "Utilisateur",
    phone: null,
    avatar_url: null,
    job_title: "Conseiller commercial",
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return {
    configured: true,
    authenticated: true,
    membershipMissing: false,
    context: {
      userId: user.id,
      profile: fallbackProfile,
      dealership,
      role: membership.role as UserRole,
      memberId: membership.id,
    },
  };
}

export async function requireUserContext(): Promise<UserContext> {
  const result = await getOptionalUserContext();
  if (!result.configured) {
    throw new Error("Supabase n'est pas configuré.");
  }
  if (!result.authenticated || !result.context) {
    throw new Error("Accès non autorisé ou concession non assignée.");
  }
  return result.context;
}

export async function writeAuditLog(params: {
  dealershipId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
}) {
  try {
    const supabase = await createClient();
    await supabase.from("audit_logs").insert({
      dealership_id: params.dealershipId,
      actor_id: params.actorId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      old_values: params.oldValues ?? null,
      new_values: params.newValues ?? null,
    });
  } catch {
    // Ne jamais bloquer l'action métier si la journalisation échoue temporairement
  }
}

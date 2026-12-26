"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { loginSchema, registerSchema } from "@/lib/validations/schemas";
import type { ActionResult } from "@/types/database";

export async function loginAction(formData: {
  email: string;
  password: string;
}): Promise<ActionResult<{ redirectTo: string }>> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error:
        "Supabase n'est pas encore configuré. Veuillez définir NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    };
  }

  const parsed = loginSchema.safeParse(formData);
  if (!parsed.success) {
    return {
      success: false,
      error: "Identifiants invalides.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
  });

  if (error) {
    return {
      success: false,
      error:
        error.message === "Invalid login credentials"
          ? "E-mail ou mot de passe incorrect."
          : error.message,
    };
  }

  revalidatePath("/", "layout");
  return { success: true, data: { redirectTo: "/dashboard" } };
}

export async function registerAction(formData: {
  full_name: string;
  email: string;
  phone?: string;
  password: string;
  confirmPassword: string;
}): Promise<ActionResult<{ message: string }>> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error: "Supabase n'est pas encore configuré.",
    };
  }

  const parsed = registerSchema.safeParse(formData);
  if (!parsed.success) {
    return {
      success: false,
      error: "Veuillez corriger les champs du formulaire.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.full_name,
        phone: parsed.data.phone ?? null,
      },
    },
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return {
    success: true,
    data: {
      message:
        "Compte créé avec succès. Vérifiez votre e-mail si la confirmation est activée, puis demandez à un administrateur de vous rattacher à votre concession.",
    },
  };
}

export async function logoutAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { registerAction } from "@/actions/auth";
import { registerSchema } from "@/lib/validations/schemas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { z } from "zod";

type RegisterValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const [submitting, setSubmitting] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterValues) => {
    setSubmitting(true);
    try {
      const res = await registerAction(values);
      if (!res.success) {
        toast.error(res.error ?? "Impossible de créer le compte");
        return;
      }
      setDoneMessage(res.data?.message ?? "Compte créé.");
      toast.success("Inscription enregistrée");
    } finally {
      setSubmitting(false);
    }
  };

  if (doneMessage) {
    return (
      <Card className="border-slate-200 shadow-lg">
        <CardHeader>
          <CheckCircle2 className="h-10 w-10 text-emerald-600 mb-2" />
          <CardTitle className="text-xl">Inscription enregistrée</CardTitle>
          <CardDescription className="text-sm text-slate-600">{doneMessage}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="navy" className="w-full">
            <Link href="/login">Retour à la connexion</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-slate-200 shadow-lg">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl font-semibold">Créer un compte</CardTitle>
        <CardDescription>
          Après inscription, un administrateur vous rattachera à votre concession.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <div className="space-y-1">
            <Label htmlFor="full_name">Nom complet</Label>
            <Input id="full_name" placeholder="Ex : Youssef Benali" {...register("full_name")} />
            {errors.full_name && (
              <p className="text-xs text-red-600">{errors.full_name.message}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="email">Adresse e-mail</Label>
            <Input id="email" type="email" placeholder="y.benali@concession.ma" {...register("email")} />
            {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="phone">Téléphone (+212)</Label>
            <Input id="phone" placeholder="+212 6 12 34 56 78" {...register("phone")} />
            {errors.phone && <p className="text-xs text-red-600">{errors.phone.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="password">Mot de passe</Label>
              <Input id="password" type="password" {...register("password")} />
              {errors.password && (
                <p className="text-xs text-red-600">{errors.password.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="confirmPassword">Confirmation</Label>
              <Input id="confirmPassword" type="password" {...register("confirmPassword")} />
              {errors.confirmPassword && (
                <p className="text-xs text-red-600">{errors.confirmPassword.message}</p>
              )}
            </div>
          </div>
          <Button type="submit" variant="navy" className="w-full h-10 mt-2" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Créer mon compte
          </Button>
        </form>
        <p className="mt-5 text-center text-xs text-slate-500">
          Déjà inscrit ?{" "}
          <Link href="/login" className="font-medium text-[#1d4ed8] hover:underline">
            Se connecter
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

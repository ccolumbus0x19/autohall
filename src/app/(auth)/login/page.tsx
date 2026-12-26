"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CarFront, Loader2, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { loginAction } from "@/actions/auth";
import { loginSchema } from "@/lib/validations/schemas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { z } from "zod";

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitting(true);
    try {
      const res = await loginAction(values);
      if (!res.success) {
        toast.error(res.error ?? "Échec de la connexion");
        return;
      }
      toast.success("Connexion réussie");
      router.push(res.data?.redirectTo ?? "/dashboard");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="border-slate-200 shadow-lg">
      <CardHeader className="space-y-2 pb-4">
        <div className="flex items-center gap-2.5 lg:hidden mb-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0b192c]">
            <CarFront className="h-4 w-4 text-white" />
          </div>
          <span className="font-bold tracking-tight text-[#0b192c]">AUTO HALL CRM</span>
        </div>
        <CardTitle className="text-2xl font-semibold tracking-tight">Connexion</CardTitle>
        <CardDescription className="text-sm">
          Connectez-vous à votre espace commercial Auto Hall.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Adresse e-mail professionnelle</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                id="email"
                type="email"
                placeholder="prenom.nom@concession.ma"
                className="pl-9"
                autoComplete="email"
                {...register("email")}
              />
            </div>
            {errors.email && (
              <p className="text-xs text-red-600">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Mot de passe</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                className="pl-9"
                autoComplete="current-password"
                {...register("password")}
              />
            </div>
            {errors.password && (
              <p className="text-xs text-red-600">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" variant="navy" className="w-full h-10" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Se connecter
          </Button>
        </form>

        <div className="mt-6 text-center text-xs text-slate-500">
          Nouveau collaborateur ?{" "}
          <Link href="/register" className="font-medium text-[#1d4ed8] hover:underline">
            Créer un compte
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

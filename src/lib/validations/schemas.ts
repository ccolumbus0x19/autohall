import { z } from "zod";

const moroccanPhoneRegex = /^(\+?212|00212|0)[5-7]\d{8}$|^\+?\d{8,15}$/;

export const phoneSchema = z
  .string()
  .trim()
  .min(8, "Numéro de téléphone invalide")
  .transform((v) => v.replace(/[\s.\-()]/g, ""))
  .refine((v) => moroccanPhoneRegex.test(v), {
    message: "Format marocain attendu (ex: +212 6 12 34 56 78 ou 0612345678)",
  });

export const optionalEmailSchema = z
  .string()
  .trim()
  .email("Adresse e-mail invalide")
  .or(z.literal(""))
  .optional()
  .nullable();

export const loginSchema = z.object({
  email: z.string().trim().email("Veuillez saisir une adresse e-mail valide"),
  password: z.string().min(6, "Le mot de passe doit contenir au moins 6 caractères"),
});

export const registerSchema = z
  .object({
    full_name: z.string().trim().min(2, "Nom complet requis"),
    email: z.string().trim().email("Adresse e-mail invalide"),
    phone: phoneSchema.optional().or(z.literal("")),
    password: z.string().min(8, "Minimum 8 caractères"),
    confirmPassword: z.string().min(8, "Confirmation requise"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Les mots de passe ne correspondent pas",
    path: ["confirmPassword"],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Le mot de passe actuel est requis"),
    newPassword: z.string().min(8, "Minimum 8 caractères"),
    confirmPassword: z.string().min(8, "Confirmation requise"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Les mots de passe ne correspondent pas",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Le nouveau mot de passe doit être différent de l'actuel",
    path: ["newPassword"],
  });

export const customerSchema = z.object({
  full_name: z.string().trim().min(2, "Le nom complet est requis").max(120),
  phone: phoneSchema,
  secondary_phone: z.string().trim().max(25).optional().nullable(),
  email: optionalEmailSchema,
  cin: z.string().trim().max(20).optional().nullable(),
  city: z.string().trim().min(2, "La ville est requise").max(80),
  address: z.string().trim().max(250).optional().nullable(),
  profession: z.string().trim().max(100).optional().nullable(),
  company_name: z.string().trim().max(120).optional().nullable(),
  customer_type: z.enum(["individual", "company"]).default("individual"),
  preferred_channel: z
    .enum(["phone", "whatsapp", "email", "sms", "in_person"])
    .default("whatsapp"),
  source: z
    .enum([
      "walk_in",
      "phone",
      "whatsapp",
      "facebook",
      "instagram",
      "website",
      "referral",
      "advertising",
      "other",
    ])
    .default("walk_in"),
  assigned_to: z.string().uuid().optional().nullable().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const leadSchema = z.object({
  customer_id: z.string().uuid("Veuillez sélectionner un client"),
  vehicle_id: z.string().uuid().optional().nullable().or(z.literal("")),
  title: z.string().trim().max(150).optional().nullable(),
  status: z
    .enum(["new", "contacted", "qualified", "interested", "negotiation", "won", "lost"])
    .default("new"),
  source: z
    .enum([
      "walk_in",
      "phone",
      "whatsapp",
      "facebook",
      "instagram",
      "website",
      "referral",
      "advertising",
      "other",
    ])
    .default("walk_in"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  estimated_budget: z.coerce.number().min(0, "Budget invalide").optional().nullable(),
  purchase_timeline: z.string().trim().max(100).optional().nullable(),
  financing_preference: z
    .enum(["cash", "bank_transfer", "check", "financing", "leasing", "mixed"])
    .optional()
    .nullable()
    .or(z.literal("")),
  assigned_to: z.string().uuid().optional().nullable().or(z.literal("")),
  next_follow_up_at: z.string().optional().nullable(),
  lost_reason: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const vehicleSchema = z.object({
  brand: z.string().trim().min(1, "La marque est requise").max(80),
  model: z.string().trim().min(1, "Le modèle est requis").max(80),
  version: z.string().trim().min(1, "La version est requise").max(120),
  model_year: z.coerce.number().int().min(2000).max(2035),
  fuel_type: z.enum([
    "essence",
    "diesel",
    "hybride",
    "hybride_rechargeable",
    "electrique",
  ]),
  transmission: z.enum(["manuelle", "automatique"]),
  engine: z.string().trim().max(80).optional().nullable(),
  horsepower: z.coerce.number().int().positive().max(2000).optional().nullable(),
  exterior_color: z.string().trim().max(60).optional().nullable(),
  interior_color: z.string().trim().max(60).optional().nullable(),
  selling_price: z.coerce.number().min(0, "Le prix ne peut pas être négatif"),
  image_url: z.string().url("URL d'image invalide").optional().nullable().or(z.literal("")),
  availability: z
    .enum(["available", "in_stock", "in_transit", "reserved", "sold", "unavailable"])
    .default("available"),
  stock_reference: z.string().trim().max(60).optional().nullable(),
  is_sample_data: z.boolean().optional().default(false),
  specs: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
});

export const appointmentSchema = z
  .object({
    customer_id: z.string().uuid("Veuillez sélectionner un client"),
    lead_id: z.string().uuid().optional().nullable().or(z.literal("")),
    vehicle_id: z.string().uuid().optional().nullable().or(z.literal("")),
    assigned_to: z.string().uuid().optional().nullable().or(z.literal("")),
    type: z.enum([
      "first_meeting",
      "vehicle_presentation",
      "test_drive",
      "negotiation",
      "document_collection",
      "vehicle_delivery",
      "follow_up",
    ]),
    status: z
      .enum(["scheduled", "confirmed", "completed", "cancelled", "no_show"])
      .default("scheduled"),
    title: z.string().trim().min(2, "Titre requis").max(150),
    starts_at: z.string().min(1, "Date de début requise"),
    ends_at: z.string().min(1, "Date de fin requise"),
    location: z.string().trim().max(150).optional().nullable(),
    notes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((data) => new Date(data.ends_at).getTime() > new Date(data.starts_at).getTime(), {
    message: "L'heure de fin doit être postérieure à l'heure de début",
    path: ["ends_at"],
  });

export const testDriveSchema = z
  .object({
    customer_id: z.string().uuid("Veuillez sélectionner un client"),
    lead_id: z.string().uuid().optional().nullable().or(z.literal("")),
    vehicle_id: z.string().uuid("Veuillez sélectionner un véhicule"),
    assigned_to: z.string().uuid().optional().nullable().or(z.literal("")),
    starts_at: z.string().min(1, "Date de début requise"),
    ends_at: z.string().min(1, "Date de fin requise"),
    driving_license_status: z.enum(["pending", "verified", "rejected"]).default("pending"),
    driving_license_number: z.string().trim().max(50).optional().nullable(),
    status: z
      .enum(["scheduled", "in_progress", "completed", "cancelled", "no_show"])
      .default("scheduled"),
    customer_feedback: z.string().trim().max(2000).optional().nullable(),
    rating: z.coerce.number().int().min(1).max(5).optional().nullable(),
    comments: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((data) => new Date(data.ends_at).getTime() > new Date(data.starts_at).getTime(), {
    message: "L'heure de fin doit être postérieure à l'heure de début",
    path: ["ends_at"],
  });

export const quotationItemSchema = z.object({
  item_type: z.enum(["accessory", "fee", "option", "insurance", "registration"]),
  label: z.string().trim().min(1, "Libellé requis").max(150),
  quantity: z.coerce.number().int().min(1).max(99).default(1),
  unit_price: z.coerce.number().min(0),
});

export const quotationSchema = z.object({
  customer_id: z.string().uuid("Veuillez sélectionner un client"),
  lead_id: z.string().uuid().optional().nullable().or(z.literal("")),
  vehicle_id: z.string().uuid("Veuillez sélectionner un véhicule"),
  vehicle_price: z.coerce.number().min(0),
  discount_amount: z.coerce.number().min(0).default(0),
  fees_amount: z.coerce.number().min(0).default(0),
  payment_method: z
    .enum(["cash", "bank_transfer", "check", "financing", "leasing", "mixed"])
    .default("cash"),
  financing_details: z
    .object({
      down_payment: z.coerce.number().min(0).optional(),
      duration_months: z.coerce.number().int().min(6).max(84).optional(),
      monthly_estimate: z.coerce.number().min(0).optional(),
      interest_rate: z.coerce.number().min(0).max(30).optional(),
      provider: z.string().trim().max(100).optional(),
    })
    .optional(),
  valid_until: z.string().min(1, "Date de validité requise"),
  notes: z.string().trim().max(2000).optional().nullable(),
  items: z.array(quotationItemSchema).default([]),
});

export const orderSchema = z.object({
  customer_id: z.string().uuid("Veuillez sélectionner un client"),
  lead_id: z.string().uuid().optional().nullable().or(z.literal("")),
  quotation_id: z.string().uuid().optional().nullable().or(z.literal("")),
  vehicle_id: z.string().uuid("Veuillez sélectionner un véhicule"),
  status: z
    .enum([
      "pending",
      "documents_required",
      "financing_pending",
      "confirmed",
      "vehicle_allocated",
      "ready_for_delivery",
      "delivered",
      "cancelled",
    ])
    .default("pending"),
  agreed_price: z.coerce.number().min(0),
  discount_amount: z.coerce.number().min(0).default(0),
  deposit_amount: z.coerce.number().min(0).default(0),
  payment_method: z
    .enum(["cash", "bank_transfer", "check", "financing", "leasing", "mixed"])
    .default("cash"),
  financing_status: z
    .enum(["not_applicable", "pending", "submitted", "approved", "rejected"])
    .default("not_applicable"),
  order_date: z.string().min(1, "Date de commande requise"),
  estimated_delivery_date: z.string().optional().nullable(),
  chassis_number: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const paymentSchema = z.object({
  order_id: z.string().uuid(),
  amount: z.coerce.number().positive("Le montant doit être supérieur à 0"),
  payment_method: z.enum([
    "cash",
    "bank_transfer",
    "check",
    "financing",
    "leasing",
    "mixed",
  ]),
  status: z.enum(["pending", "confirmed", "rejected", "refunded"]).default("confirmed"),
  payment_date: z.string().min(1, "Date de paiement requise"),
  reference: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const followUpSchema = z.object({
  customer_id: z.string().uuid("Veuillez sélectionner un client"),
  lead_id: z.string().uuid().optional().nullable().or(z.literal("")),
  assigned_to: z.string().uuid().optional().nullable().or(z.literal("")),
  channel: z.enum(["phone", "whatsapp", "email", "sms", "in_person"]).default("phone"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  status: z.enum(["pending", "completed", "postponed", "cancelled"]).default("pending"),
  due_at: z.string().min(1, "Date d'échéance requise"),
  call_result: z.string().trim().max(500).optional().nullable(),
  next_contact_at: z.string().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const salesTargetSchema = z.object({
  user_id: z.string().uuid().optional().nullable().or(z.literal("")),
  period_month: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format YYYY-MM-DD requis"),
  target_units: z.coerce.number().int().min(0),
  target_revenue: z.coerce.number().min(0),
});

export const dealershipSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().max(250).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: optionalEmailSchema,
  tax_id: z.string().trim().max(60).optional().nullable(),
  rc_number: z.string().trim().max(60).optional().nullable(),
  default_vat_rate: z.coerce.number().min(0).max(50).default(20),
});

export const VEHICLE_IMAGE_MAX_OPTIMIZED_BYTES = 1024 * 1024; // 1 Mo max
export const VEHICLE_IMAGE_MAX_ORIGINAL_BYTES = 25 * 1024 * 1024; // 25 Mo max
export const VEHICLE_IMAGE_MAX_COUNT = 15;

export const vehicleImageRegisterSchema = z.object({
  vehicle_id: z.string().uuid("Identifiant véhicule invalide"),
  storage_path: z
    .string()
    .trim()
    .regex(
      /^vehicles\/[0-9a-fA-F-]{36}\/[0-9a-fA-F-]{36}\/[a-zA-Z0-9._-]+\.webp$/,
      "Chemin Storage WebP invalide"
    ),
  original_filename: z.string().trim().min(1, "Nom de fichier requis").max(255),
  optimized_size: z
    .number()
    .int()
    .positive("Taille optimisée invalide")
    .max(
      VEHICLE_IMAGE_MAX_OPTIMIZED_BYTES,
      "L'image optimisée dépasse la taille maximale autorisée de 1 Mo."
    ),
  original_size: z
    .number()
    .int()
    .positive("Taille originale invalide")
    .max(
      VEHICLE_IMAGE_MAX_ORIGINAL_BYTES,
      "L'image originale dépasse la limite maximale autorisée de 25 Mo."
    ),
  mime_type: z.literal("image/webp", {
    errorMap: () => ({ message: "Seul le format image/webp est autorisé." }),
  }),
  width: z.number().int().positive().max(8000).optional().nullable(),
  height: z.number().int().positive().max(8000).optional().nullable(),
  is_primary: z.boolean().optional().default(false),
  display_order: z.number().int().min(0).max(100).optional(),
});

export const vehicleImageReorderSchema = z.object({
  vehicle_id: z.string().uuid("Identifiant véhicule invalide"),
  image_ids: z
    .array(z.string().uuid("Identifiant d'image invalide"))
    .min(1, "Liste d'images requise")
    .max(VEHICLE_IMAGE_MAX_COUNT),
});

export const VEHICLE_SPEC_SHEET_MAX_BYTES = 15 * 1024 * 1024; // 15 Mo max

export const vehicleSpecSheetRegisterSchema = z.object({
  vehicle_id: z.string().uuid("Identifiant véhicule invalide"),
  storage_path: z
    .string()
    .trim()
    .regex(
      /^vehicles\/[0-9a-fA-F-]{36}\/[0-9a-fA-F-]{36}\/spec_[a-zA-Z0-9._-]+\.pdf$/,
      "Chemin Storage PDF invalide"
    ),
  original_filename: z.string().trim().min(1, "Nom de fichier requis").max(255),
  file_size: z
    .number()
    .int()
    .positive("Taille de fichier invalide")
    .max(
      VEHICLE_SPEC_SHEET_MAX_BYTES,
      "La fiche technique dépasse la taille maximale autorisée de 15 Mo."
    ),
});

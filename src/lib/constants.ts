import type {
  AppointmentStatus,
  AppointmentType,
  CommunicationChannel,
  CustomerType,
  DocumentCategory,
  FinancingStatus,
  FollowUpStatus,
  FuelType,
  LeadSource,
  LeadStatus,
  LicenseVerificationStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PriorityLevel,
  QuotationStatus,
  TestDriveStatus,
  TransmissionType,
  UserRole,
  VehicleAvailability,
} from "@/types/database";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Administrateur",
  sales_manager: "Directeur commercial",
  salesperson: "Conseiller commercial",
};

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  individual: "Particulier",
  company: "Entreprise",
};

export const CHANNEL_LABELS: Record<CommunicationChannel, string> = {
  phone: "Téléphone",
  whatsapp: "WhatsApp",
  email: "E-mail",
  sms: "SMS",
  in_person: "En concession",
};

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  walk_in: "Visite showroom",
  phone: "Appel téléphonique",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  instagram: "Instagram",
  website: "Site web",
  referral: "Recommandation",
  advertising: "Publicité",
  other: "Autre",
};

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Nouveau",
  contacted: "Contacté",
  qualified: "Qualifié",
  interested: "Intéressé",
  negotiation: "Négociation",
  won: "Gagné",
  lost: "Perdu",
};

export const LEAD_STATUS_ORDER: LeadStatus[] = [
  "new",
  "contacted",
  "qualified",
  "interested",
  "negotiation",
  "won",
  "lost",
];

export const LEAD_STATUS_COLORS: Record<LeadStatus, string> = {
  new: "bg-slate-100 text-slate-700 border-slate-200",
  contacted: "bg-sky-50 text-sky-700 border-sky-200",
  qualified: "bg-blue-50 text-blue-700 border-blue-200",
  interested: "bg-indigo-50 text-indigo-700 border-indigo-200",
  negotiation: "bg-amber-50 text-amber-700 border-amber-200",
  won: "bg-emerald-50 text-emerald-700 border-emerald-200",
  lost: "bg-rose-50 text-rose-700 border-rose-200",
};

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  low: "Basse",
  medium: "Moyenne",
  high: "Haute",
  urgent: "Urgente",
};

export const PRIORITY_COLORS: Record<PriorityLevel, string> = {
  low: "bg-slate-100 text-slate-600 border-slate-200",
  medium: "bg-blue-50 text-blue-700 border-blue-200",
  high: "bg-amber-50 text-amber-700 border-amber-200",
  urgent: "bg-rose-50 text-rose-700 border-rose-200",
};

export const VEHICLE_AVAILABILITY_LABELS: Record<VehicleAvailability, string> = {
  available: "Disponible",
  in_stock: "En stock",
  in_transit: "En transit",
  reserved: "Réservé",
  sold: "Vendu",
  unavailable: "Indisponible",
};

export const VEHICLE_AVAILABILITY_COLORS: Record<VehicleAvailability, string> = {
  available: "bg-emerald-50 text-emerald-700 border-emerald-200",
  in_stock: "bg-blue-50 text-blue-700 border-blue-200",
  in_transit: "bg-sky-50 text-sky-700 border-sky-200",
  reserved: "bg-amber-50 text-amber-700 border-amber-200",
  sold: "bg-slate-200 text-slate-700 border-slate-300",
  unavailable: "bg-rose-50 text-rose-700 border-rose-200",
};

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  essence: "Essence",
  diesel: "Diesel",
  hybride: "Hybride",
  hybride_rechargeable: "Hybride rechargeable",
  electrique: "Électrique",
};

export const TRANSMISSION_LABELS: Record<TransmissionType, string> = {
  manuelle: "Manuelle",
  automatique: "Automatique",
};

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
  first_meeting: "Premier contact",
  vehicle_presentation: "Présentation véhicule",
  test_drive: "Essai routier",
  negotiation: "Négociation commerciale",
  document_collection: "Collecte des documents",
  vehicle_delivery: "Livraison véhicule",
  follow_up: "Suivi client",
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Planifié",
  confirmed: "Confirmé",
  completed: "Terminé",
  cancelled: "Annulé",
  no_show: "Absent",
};

export const APPOINTMENT_STATUS_COLORS: Record<AppointmentStatus, string> = {
  scheduled: "bg-blue-50 text-blue-700 border-blue-200",
  confirmed: "bg-indigo-50 text-indigo-700 border-indigo-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200",
  no_show: "bg-rose-50 text-rose-700 border-rose-200",
};

export const LICENSE_STATUS_LABELS: Record<LicenseVerificationStatus, string> = {
  pending: "En attente",
  verified: "Vérifié",
  rejected: "Refusé",
};

export const TEST_DRIVE_STATUS_LABELS: Record<TestDriveStatus, string> = {
  scheduled: "Planifié",
  in_progress: "En cours",
  completed: "Terminé",
  cancelled: "Annulé",
  no_show: "Absent",
};

export const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  draft: "Brouillon",
  sent: "Envoyé",
  accepted: "Accepté",
  rejected: "Refusé",
  expired: "Expiré",
};

export const QUOTATION_STATUS_COLORS: Record<QuotationStatus, string> = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  sent: "bg-blue-50 text-blue-700 border-blue-200",
  accepted: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
  expired: "bg-amber-50 text-amber-700 border-amber-200",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Espèces",
  bank_transfer: "Virement bancaire",
  check: "Chèque",
  financing: "Crédit auto",
  leasing: "LOA / Leasing",
  mixed: "Mixte",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "En attente",
  documents_required: "Documents requis",
  financing_pending: "Financement en cours",
  confirmed: "Confirmée",
  vehicle_allocated: "Véhicule affecté",
  ready_for_delivery: "Prêt à livrer",
  delivered: "Livrée",
  cancelled: "Annulée",
};

export const ORDER_STATUS_COLORS: Record<OrderStatus, string> = {
  pending: "bg-slate-100 text-slate-700 border-slate-200",
  documents_required: "bg-amber-50 text-amber-700 border-amber-200",
  financing_pending: "bg-sky-50 text-sky-700 border-sky-200",
  confirmed: "bg-blue-50 text-blue-700 border-blue-200",
  vehicle_allocated: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ready_for_delivery: "bg-teal-50 text-teal-700 border-teal-200",
  delivered: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled: "bg-rose-50 text-rose-700 border-rose-200",
};

export const FINANCING_STATUS_LABELS: Record<FinancingStatus, string> = {
  not_applicable: "Non applicable",
  pending: "En attente",
  submitted: "Dossier déposé",
  approved: "Approuvé",
  rejected: "Refusé",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "En attente",
  confirmed: "Confirmé",
  rejected: "Rejeté",
  refunded: "Remboursé",
};

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  pending: "À faire",
  completed: "Terminée",
  postponed: "Reportée",
  cancelled: "Annulée",
};

export const FOLLOW_UP_STATUS_COLORS: Record<FollowUpStatus, string> = {
  pending: "bg-blue-50 text-blue-700 border-blue-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  postponed: "bg-amber-50 text-amber-700 border-amber-200",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200",
};

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  cin: "CIN",
  driving_license: "Permis de conduire",
  quotation: "Devis commercial",
  purchase_order: "Bon de commande",
  financing: "Dossier financement",
  payment_receipt: "Reçu de paiement",
  delivery_note: "Bon de livraison",
  other: "Autre document",
};

export const CHECKLIST_LABELS: Record<string, string> = {
  cin: "Copie CIN",
  driving_license: "Permis de conduire",
  purchase_order: "Bon de commande signé",
  financing_agreement: "Accord de financement",
  payment_receipt: "Reçu(s) de paiement",
  delivery_note: "Procès-verbal de livraison",
};

export const MOROCCAN_CITIES = [
  "Casablanca",
  "Rabat",
  "Marrakech",
  "Tanger",
  "Fès",
  "Agadir",
  "Meknès",
  "Oujda",
  "Kénitra",
  "Tétouan",
  "Salé",
  "Mohammédia",
  "El Jadida",
  "Safi",
  "Beni Mellal",
  "Nador",
  "Laâyoune",
  "Dakhla",
] as const;

export const PURCHASE_TIMELINES = [
  "Immédiat (< 15 jours)",
  "Sous 1 mois",
  "1 à 3 mois",
  "3 à 6 mois",
  "Plus de 6 mois",
] as const;

export const QUOTATION_ITEM_TYPE_LABELS: Record<string, string> = {
  accessory: "Accessoire",
  fee: "Frais additionnel",
  option: "Option constructeur",
  insurance: "Assurance",
  registration: "Immatriculation / Carte grise",
};

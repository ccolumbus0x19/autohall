export type UserRole = "admin" | "sales_manager" | "salesperson";
export type CustomerType = "individual" | "company";
export type CommunicationChannel = "phone" | "whatsapp" | "email" | "sms" | "in_person";
export type LeadSource =
  | "walk_in"
  | "phone"
  | "whatsapp"
  | "facebook"
  | "instagram"
  | "website"
  | "referral"
  | "advertising"
  | "other";
export type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "interested"
  | "negotiation"
  | "won"
  | "lost";
export type PriorityLevel = "low" | "medium" | "high" | "urgent";
export type VehicleAvailability =
  | "available"
  | "in_stock"
  | "in_transit"
  | "reserved"
  | "sold"
  | "unavailable";
export type FuelType =
  | "essence"
  | "diesel"
  | "hybride"
  | "hybride_rechargeable"
  | "electrique";
export type TransmissionType = "manuelle" | "automatique";
export type AppointmentType =
  | "first_meeting"
  | "vehicle_presentation"
  | "test_drive"
  | "negotiation"
  | "document_collection"
  | "vehicle_delivery"
  | "follow_up";
export type AppointmentStatus =
  | "scheduled"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no_show";
export type LicenseVerificationStatus = "pending" | "verified" | "rejected";
export type TestDriveStatus =
  | "scheduled"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show";
export type QuotationStatus = "draft" | "sent" | "accepted" | "rejected" | "expired";
export type PaymentMethod =
  | "cash"
  | "bank_transfer"
  | "check"
  | "financing"
  | "leasing"
  | "mixed";
export type OrderStatus =
  | "pending"
  | "documents_required"
  | "financing_pending"
  | "confirmed"
  | "vehicle_allocated"
  | "ready_for_delivery"
  | "delivered"
  | "cancelled";
export type FinancingStatus =
  | "not_applicable"
  | "pending"
  | "submitted"
  | "approved"
  | "rejected";
export type PaymentStatus = "pending" | "confirmed" | "rejected" | "refunded";
export type FollowUpStatus = "pending" | "completed" | "postponed" | "cancelled";
export type DocumentCategory =
  | "cin"
  | "driving_license"
  | "quotation"
  | "purchase_order"
  | "financing"
  | "payment_receipt"
  | "delivery_note"
  | "other";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  job_title: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Dealership {
  id: string;
  name: string;
  code: string;
  city: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  tax_id: string | null;
  rc_number: string | null;
  logo_url: string | null;
  currency: string;
  default_vat_rate: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

export interface DealershipMember {
  id: string;
  dealership_id: string;
  user_id: string;
  role: UserRole;
  manager_id: string | null;
  is_active: boolean;
  joined_at: string;
  profile?: Profile;
}

export interface Customer {
  id: string;
  dealership_id: string;
  full_name: string;
  phone: string;
  phone_normalized: string;
  secondary_phone: string | null;
  email: string | null;
  email_normalized: string | null;
  cin: string | null;
  city: string;
  address: string | null;
  profession: string | null;
  company_name: string | null;
  customer_type: CustomerType;
  preferred_channel: CommunicationChannel;
  source: LeadSource;
  assigned_to: string | null;
  notes: string | null;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  assignee?: Pick<Profile, "id" | "full_name" | "email"> | null;
}

export interface VehicleImage {
  id: string;
  dealership_id: string;
  vehicle_id: string;
  storage_path: string;
  original_filename: string;
  optimized_size: number;
  original_size: number;
  mime_type: "image/webp";
  width: number | null;
  height: number | null;
  is_primary: boolean;
  display_order: number;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
  /** URL signée éphémère générée à la lecture (jamais persistée en base) */
  signed_url?: string | null;
}

export interface Vehicle {
  id: string;
  dealership_id: string;
  brand: string;
  model: string;
  version: string;
  model_year: number;
  fuel_type: FuelType;
  transmission: TransmissionType;
  engine: string | null;
  horsepower: number | null;
  exterior_color: string | null;
  interior_color: string | null;
  selling_price: number;
  image_url: string | null;
  spec_sheet_path?: string | null;
  spec_sheet_filename?: string | null;
  spec_sheet_size?: number | null;
  spec_sheet_updated_at?: string | null;
  spec_sheet_share_token?: string | null;
  specs: Record<string, string | number | boolean | null>;
  availability: VehicleAvailability;
  stock_reference: string | null;
  is_sample_data: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  images?: VehicleImage[];
}

export interface CustomerVehicleInterest {
  id: string;
  dealership_id: string;
  customer_id: string;
  vehicle_id: string;
  interest_level: PriorityLevel;
  notes: string | null;
  created_at: string;
  vehicle?: Vehicle | null;
}

export interface CustomerNote {
  id: string;
  dealership_id: string;
  customer_id: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  author?: Pick<Profile, "id" | "full_name"> | null;
}

export interface Lead {
  id: string;
  dealership_id: string;
  customer_id: string;
  vehicle_id: string | null;
  title: string | null;
  status: LeadStatus;
  source: LeadSource;
  priority: PriorityLevel;
  estimated_budget: number | null;
  purchase_timeline: string | null;
  financing_preference: PaymentMethod | null;
  assigned_to: string | null;
  next_follow_up_at: string | null;
  lost_reason: string | null;
  closed_at: string | null;
  position: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  customer?: Pick<Customer, "id" | "full_name" | "phone" | "phone_normalized" | "email" | "city"> | null;
  vehicle?: Pick<Vehicle, "id" | "brand" | "model" | "version" | "selling_price"> | null;
  assignee?: Pick<Profile, "id" | "full_name"> | null;
}

export interface LeadActivity {
  id: string;
  dealership_id: string;
  lead_id: string | null;
  customer_id: string;
  activity_type: string;
  summary: string;
  from_status: string | null;
  to_status: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  created_by: string | null;
  author?: Pick<Profile, "id" | "full_name"> | null;
}

export interface Appointment {
  id: string;
  dealership_id: string;
  customer_id: string;
  lead_id: string | null;
  vehicle_id: string | null;
  assigned_to: string | null;
  type: AppointmentType;
  status: AppointmentStatus;
  title: string;
  starts_at: string;
  ends_at: string;
  location: string | null;
  reminder_sent: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  customer?: Pick<Customer, "id" | "full_name" | "phone"> | null;
  vehicle?: Pick<Vehicle, "id" | "brand" | "model" | "version"> | null;
  assignee?: Pick<Profile, "id" | "full_name"> | null;
}

export interface TestDrive {
  id: string;
  dealership_id: string;
  customer_id: string;
  lead_id: string | null;
  appointment_id: string | null;
  vehicle_id: string;
  assigned_to: string | null;
  starts_at: string;
  ends_at: string;
  driving_license_status: LicenseVerificationStatus;
  driving_license_number: string | null;
  status: TestDriveStatus;
  customer_feedback: string | null;
  rating: number | null;
  comments: string | null;
  created_at: string;
  updated_at: string;
  customer?: Pick<Customer, "id" | "full_name" | "phone"> | null;
  vehicle?: Pick<Vehicle, "id" | "brand" | "model" | "version"> | null;
  assignee?: Pick<Profile, "id" | "full_name"> | null;
}

export interface QuotationItem {
  id: string;
  dealership_id: string;
  quotation_id: string;
  item_type: "accessory" | "fee" | "option" | "insurance" | "registration";
  label: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  created_at: string;
}

export interface FinancingDetails {
  down_payment?: number;
  duration_months?: number;
  monthly_estimate?: number;
  interest_rate?: number;
  provider?: string;
}

export interface Quotation {
  id: string;
  dealership_id: string;
  reference: string;
  revision: number;
  customer_id: string;
  lead_id: string | null;
  vehicle_id: string;
  salesperson_id: string | null;
  status: QuotationStatus;
  vehicle_price: number;
  discount_amount: number;
  fees_amount: number;
  accessories_total: number;
  total_price: number;
  payment_method: PaymentMethod;
  financing_details: FinancingDetails;
  valid_until: string;
  notes: string | null;
  sent_at: string | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
  customer?: Customer | null;
  vehicle?: Vehicle | null;
  salesperson?: Pick<Profile, "id" | "full_name" | "email" | "phone"> | null;
  items?: QuotationItem[];
}

export interface QuotationRevision {
  id: string;
  quotation_id: string;
  revision: number;
  snapshot: Record<string, unknown>;
  change_summary: string | null;
  created_at: string;
  created_by: string | null;
}

export interface DocumentChecklist {
  cin: boolean;
  driving_license: boolean;
  purchase_order: boolean;
  financing_agreement: boolean;
  payment_receipt: boolean;
  delivery_note: boolean;
}

export interface Order {
  id: string;
  dealership_id: string;
  reference: string;
  customer_id: string;
  lead_id: string | null;
  quotation_id: string | null;
  vehicle_id: string;
  salesperson_id: string | null;
  status: OrderStatus;
  agreed_price: number;
  discount_amount: number;
  deposit_amount: number;
  paid_amount: number;
  remaining_balance: number;
  payment_method: PaymentMethod;
  financing_status: FinancingStatus;
  order_date: string;
  estimated_delivery_date: string | null;
  delivered_at: string | null;
  chassis_number: string | null;
  document_checklist: DocumentChecklist;
  notes: string | null;
  created_at: string;
  updated_at: string;
  customer?: Pick<Customer, "id" | "full_name" | "phone" | "email" | "city"> | null;
  vehicle?: Pick<Vehicle, "id" | "brand" | "model" | "version" | "exterior_color"> | null;
  salesperson?: Pick<Profile, "id" | "full_name"> | null;
  payments?: Payment[];
}

export interface Payment {
  id: string;
  dealership_id: string;
  order_id: string;
  customer_id: string;
  amount: number;
  payment_method: PaymentMethod;
  status: PaymentStatus;
  payment_date: string;
  reference: string | null;
  notes: string | null;
  created_at: string;
  created_by: string | null;
}

export interface FollowUp {
  id: string;
  dealership_id: string;
  customer_id: string;
  lead_id: string | null;
  assigned_to: string | null;
  channel: CommunicationChannel;
  priority: PriorityLevel;
  status: FollowUpStatus;
  due_at: string;
  completed_at: string | null;
  call_result: string | null;
  next_contact_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  customer?: Pick<Customer, "id" | "full_name" | "phone" | "phone_normalized" | "email"> | null;
  lead?: Pick<Lead, "id" | "title" | "status"> | null;
  assignee?: Pick<Profile, "id" | "full_name"> | null;
}

export interface CustomerDocument {
  id: string;
  dealership_id: string;
  customer_id: string;
  order_id: string | null;
  category: DocumentCategory;
  title: string;
  storage_bucket: string;
  storage_path: string;
  mime_type: string | null;
  file_size: number | null;
  uploaded_by: string | null;
  notes: string | null;
  created_at: string;
  customer?: Pick<Customer, "id" | "full_name"> | null;
  uploader?: Pick<Profile, "id" | "full_name"> | null;
}

export interface SalesTarget {
  id: string;
  dealership_id: string;
  user_id: string | null;
  period_month: string;
  target_units: number;
  target_revenue: number;
  created_at: string;
  profile?: Pick<Profile, "id" | "full_name"> | null;
}

export interface Notification {
  id: string;
  dealership_id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AuditLog {
  id: string;
  dealership_id: string | null;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
  actor?: Pick<Profile, "id" | "full_name" | "email"> | null;
}

export interface UserContext {
  userId: string;
  profile: Profile;
  dealership: Dealership;
  role: UserRole;
  memberId: string;
}

export interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  duplicate?: {
    id: string;
    full_name: string;
    phone: string;
    email: string | null;
    matchField: "phone" | "email";
  };
}

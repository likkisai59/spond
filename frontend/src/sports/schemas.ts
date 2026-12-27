import { z } from "zod";
import {
  EVENT_TYPES,
  GROUP_CATEGORIES,
  GROUP_VISIBILITIES,
  MEMBER_ROLES,
  SPORT_TYPES,
} from "@/types";
import { emailSchema, nameSchema, passwordSchema, requiredStringSchema } from "@/utils/validation";

export const createGroupSchema = z.object({
  name: requiredStringSchema("Group name", 2),
  description: requiredStringSchema("Description", 10),
  sportType: z.enum(SPORT_TYPES, { message: "Select a sport" }),
  category: z.enum(GROUP_CATEGORIES, { message: "Select a category" }),
  location: requiredStringSchema("City", 2).regex(/^[a-zA-Z\s,.-]+$/, "City cannot contain numbers"),
  visibility: z.enum(GROUP_VISIBILITIES, { message: "Choose a visibility" }),
});
export type CreateGroupFormData = z.infer<typeof createGroupSchema>;

export const addMemberSchema = z.object({
  name: nameSchema,
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .regex(
      /^[a-zA-Z0-9._%+-]+@(gmail|yahoo)\.com$/i,
      "Enter a valid email address"
    ),
  role: z.enum(MEMBER_ROLES, { message: "Select a role" }),
});
export type AddMemberFormData = z.infer<typeof addMemberSchema>;

export const createEventSchema = z
  .object({
    groupId: z.string().min(1, "Select a group"),
    type: z.enum(EVENT_TYPES, { message: "Select an event type" }),
    name: requiredStringSchema("Event name", 2),
    date: requiredStringSchema("Date")
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Please enter a valid date")
      .refine((val) => {
        const [year] = val.split("-").map(Number);
        const currentYear = new Date().getFullYear();
        return year >= currentYear && year <= currentYear + 10;
      }, "Please enter a valid year.")
      .refine((val) => {
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        return val >= today;
      }, "Date cannot be in the past."),
    startTime: requiredStringSchema("Start time"),
    endTime: requiredStringSchema("End time"),
    location: requiredStringSchema("Location", 2),
    description: requiredStringSchema("Description", 5),
    notifyMembers: z.boolean(),
  })
  .refine(
    (data) => {
      if (!data.date || !data.startTime) return true;
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (data.date === today) {
        const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        return data.startTime > currentTime;
      }
      return true;
    },
    {
      message: "Start time must be in the future.",
      path: ["startTime"],
    }
  )
  .refine(
    (data) => {
      if (!data.date || !data.endTime) return true;
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (data.date === today) {
        const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        return data.endTime > currentTime;
      }
      return true;
    },
    {
      message: "End time must be after the current time",
      path: ["endTime"],
    }
  )
  .refine(
    (data) => {
      if (!data.startTime || !data.endTime) return true;
      return data.endTime > data.startTime;
    },
    {
      message: "End time must be after start time.",
      path: ["endTime"],
    }
  );
export type CreateEventFormData = z.infer<typeof createEventSchema>;

export const createPollSchema = z.object({
  groupId: z.string().min(1, "Select a group"),
  question: requiredStringSchema("Question", 5),
  options: z
    .array(z.object({ label: requiredStringSchema("Option", 1) }))
    .min(2, "Add at least two options")
    .max(6, "Maximum six options"),
  multipleChoice: z.boolean(),
  expiresAt: requiredStringSchema("Expiry date")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Please enter a valid date")
    .refine((val) => {
      const [year] = val.split("-").map(Number);
      const currentYear = new Date().getFullYear();
      return year >= currentYear && year <= currentYear + 5;
    }, "Please enter a valid year.")
    .refine((val) => {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      return val >= today;
    }, "Expiry date cannot be in the past."),
});
export type CreatePollFormData = z.infer<typeof createPollSchema>;

export const createPaymentSchema = z.object({
  groupId: z.string().min(1, "Select a group"),
  title: requiredStringSchema("Payment title", 3),
  amount: z.coerce
    .number({ message: "Enter a valid amount" })
    .positive("Amount must be greater than zero"),
  dueDate: requiredStringSchema("Due date"),
  description: z.string().optional(),
});
export type CreatePaymentFormData = z.infer<typeof createPaymentSchema>;

export const profileSettingsSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{10,16}$/, "Phone number must be at least 10 characters")
    .refine(
      (val) => !val || val.replace(/\D/g, "").length >= 10,
      { message: "Phone number must contain at least 10 digits" }
    )
    .or(z.literal("")),
  clubName: z
    .string()
    .trim()
    .max(100, "Club name must be 100 characters or fewer")
    .refine((val) => !val || val.length >= 2, {
      message: "Club name must be at least 2 characters",
    })
    .optional(),
});
export type ProfileSettingsFormData = z.infer<typeof profileSettingsSchema>;

export const notificationSettingsSchema = z.object({
  emailNotifications: z.boolean(),
  pushNotifications: z.boolean(),
  eventReminders: z.boolean(),
  pollNotifications: z.boolean(),
  paymentReminders: z.boolean(),
  messageNotifications: z.boolean(),
  weeklyDigest: z.boolean(),
});
export type NotificationSettingsFormData = z.infer<
  typeof notificationSettingsSchema
>;

export const securitySettingsSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((data) => !data.currentPassword || data.newPassword !== data.currentPassword, {
    message: "New password and current password should not be same",
    path: ["newPassword"],
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });
export type SecuritySettingsFormData = z.infer<typeof securitySettingsSchema>;

export const preferencesSchema = z.object({
  language: z.enum(["en", "hi", "ta", "te"]),
  timezone: z.enum(["IST", "GMT", "EST"]),
});
export type PreferencesFormData = z.infer<typeof preferencesSchema>;

export const createVenueSchema = z.object({
  name: requiredStringSchema("Venue name", 2)
    .regex(/^[a-zA-Z\s.'-]+$/, "Venue name must contain only alphabetic characters and spaces"),
  description: requiredStringSchema("Description", 10),
  sportType: z.union([z.string(), z.array(z.string())]).optional(),
  address: requiredStringSchema("Address", 5),
  city: requiredStringSchema("City", 2).regex(/^[a-zA-Z\s,.-]+$/, "City cannot contain numbers"),
  state: z.string().optional(),
  country: z.string().optional(),
  contactName: requiredStringSchema("Contact name", 2)
    .regex(/^[a-zA-Z\s]*$/, "Contact name must contain only alphabetic characters and spaces"),
  contactPhone: z
    .string()
    .trim()
    .min(1, "Phone number is required")
    .regex(/^\d{10}$/, "Phone number must be exactly 10 digits (numbers only)"),
  openingTime: requiredStringSchema("Opening time"),
  closingTime: requiredStringSchema("Closing time"),
}).refine(
  (data) => {
    if (!data.openingTime || !data.closingTime) return true;
    return data.closingTime > data.openingTime;
  },
  {
    message: "Closing time must be strictly after opening time",
    path: ["closingTime"],
  }
);
export type CreateVenueFormData = z.infer<typeof createVenueSchema>;

export const createSlotSchema = z.object({
  date: requiredStringSchema("Date"),
  startTime: requiredStringSchema("Start time"),
  endTime: requiredStringSchema("End time"),
  price: z.coerce.number().positive("Price must be greater than zero"),
}).refine((data) => data.endTime > data.startTime, {
  message: "End time must be after start time",
  path: ["endTime"],
});
export type CreateSlotFormData = z.infer<typeof createSlotSchema>;

export const generateSlotsSchema = z.object({
  startDate: requiredStringSchema("Start Date"),
  endDate: requiredStringSchema("End Date"),
  startTime: requiredStringSchema("Start time"),
  endTime: requiredStringSchema("End time"),
  slotDurationMinutes: z.coerce.number().positive("Duration must be greater than zero"),
  price: z.coerce.number().positive("Price must be greater than zero"),
}).refine((data) => data.endDate >= data.startDate, {
  message: "End date must be after or same as start date",
  path: ["endDate"],
});
export type GenerateSlotsFormData = z.infer<typeof generateSlotsSchema>;


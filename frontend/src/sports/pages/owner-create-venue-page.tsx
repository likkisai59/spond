"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ImagePlus, Loader2, X } from "lucide-react";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/shared/card";
import {
  Form,
  FormInput,
  FormTextarea,
} from "@/components/forms";
import { useAppDispatch } from "@/store/hooks";
import { notificationAdded } from "@/store/slices/notification-slice";
import { createVenueSchema, type CreateVenueFormData } from "../schemas";
import { SPORT_TYPES } from "@/types";
import { ROUTES } from "@/constants";
import { filesService, venuesService } from "@/services/sports";
import { cn } from "@/utils/cn";
import { formatImageUrl } from "@/utils/helpers";

const MAX_VENUE_IMAGES = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function OwnerCreateVenuePage() {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const form = useForm<CreateVenueFormData>({
    resolver: zodResolver(createVenueSchema),
    mode: "onChange",
    defaultValues: {
      name: "",
      description: "",
      sportType: undefined,
      address: "",
      city: "",
      state: "",
      country: "",
      contactName: "",
      contactPhone: "",
      openingTime: "",
      closingTime: "",
    },
  });

  const [selectedSports, setSelectedSports] = useState<string[]>([]);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    if (uploadedImages.length + files.length > MAX_VENUE_IMAGES) {
      setImageError(`You can upload up to ${MAX_VENUE_IMAGES} venue images.`);
      return;
    }

    const invalidType = files.find((f) => !f.type.startsWith("image/"));
    if (invalidType) {
      setImageError("Only image files (PNG, JPG, WEBP) are allowed.");
      return;
    }

    const tooLarge = files.find((f) => f.size > MAX_IMAGE_BYTES);
    if (tooLarge) {
      setImageError("Each image must be 10 MB or smaller.");
      return;
    }

    setImageError(null);
    setUploadingImages(true);
    try {
      const nextUrls: string[] = [];
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("module", "sports");
        formData.append("folder", "Venues");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const res: any = await filesService.upload(formData);
        const fileUrl =
          res?.data?.data?.fileUrl ||
          res?.data?.data?.file_url ||
          res?.data?.fileUrl ||
          res?.data?.file_url;
        if (!fileUrl) {
          throw new Error(`Upload succeeded without file URL for ${file.name}`);
        }
        nextUrls.push(fileUrl);
      }
      setUploadedImages((prev) => [...prev, ...nextUrls]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to upload image(s).";
      setImageError(message);
      dispatch(
        notificationAdded({
          title: "Image upload failed",
          message,
          variant: "error",
        })
      );
    } finally {
      setUploadingImages(false);
    }
  };

  const removeUploadedImage = (index: number) => {
    setUploadedImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const toggleSport = (sport: string) => {
    const updated = selectedSports.includes(sport)
      ? selectedSports.filter((s) => s !== sport)
      : [...selectedSports, sport];
    setSelectedSports(updated);
    form.setValue("sportType", updated.join(", "));
  };

  const { control, handleSubmit, formState } = form;

  const onSubmit: SubmitHandler<CreateVenueFormData> = async (data) => {
    try {
      await venuesService.create({
        name: data.name,
        description: data.description,
        sport_type: selectedSports.length > 0 ? selectedSports.join(", ") : (data.sportType || ""),
        address: data.address,
        city: data.city,
        state: data.state,
        country: data.country,
        contact_name: data.contactName,
        contact_phone: data.contactPhone,
        opening_time: data.openingTime,
        closing_time: data.closingTime,
        amenities: [],
        images: uploadedImages,
      });
      
      dispatch(
        notificationAdded({
          title: "Venue created",
          message: `${data.name} has been added to your venues.`,
          variant: "success",
        })
      );
      router.push(ROUTES.SPORTS_OWNER_VENUES);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      dispatch(
        notificationAdded({
          title: "Error creating venue",
          message: error.message || "Failed to create venue.",
          variant: "error",
        })
      );
    }
  };

  return (
    <PageContainer as="main" className="max-w-3xl">
      <Breadcrumb
        items={[
          { label: "Home", href: ROUTES.HOME },
          { label: "Sports", href: ROUTES.SPORTS },
          { label: "My Venues", href: ROUTES.SPORTS_OWNER_VENUES },
          { label: "Add Venue" },
        ]}
        className="mb-4"
      />

      <PageHeader
        title="Add a venue"
        description="List your venue to start accepting bookings."
        actions={
          <Button asChild variant="ghost">
            <Link href={ROUTES.SPORTS_OWNER_VENUES}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to my venues
            </Link>
          </Button>
        }
      />

      <Card className="mt-8 animate-fade-in-up p-6 sm:p-8">
        <Form {...form}>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
            <FormInput
              control={control}
              name="name"
              label="Venue name"
              placeholder="e.g. Downtown Sports Arena"
            />
            <FormTextarea
              control={control}
              name="description"
              label="Description"
              placeholder="Tell players about your venue..."
              rows={4}
            />
            <div className="space-y-2">
              <label className="text-sm font-semibold">Available Sports (Select multiple)</label>
              <div className="flex flex-wrap gap-2">
                {SPORT_TYPES.map((sport) => {
                  const isSelected = selectedSports.includes(sport);
                  return (
                    <button
                      key={sport}
                      type="button"
                      onClick={() => toggleSport(sport)}
                      className={cn(
                        "rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all",
                        isSelected
                          ? "border-accent bg-accent text-accent-foreground shadow-sm"
                          : "border-border/70 bg-card hover:border-border hover:bg-muted/50 text-muted-foreground"
                      )}
                    >
                      {sport}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-6 sm:grid-cols-2">
              <FormInput
                control={control}
                name="address"
                label="Street Address"
                placeholder="123 Main St"
              />
              <FormInput
                control={control}
                name="city"
                label="City"
                placeholder="e.g. New York"
              />
            </div>
            
            <div className="grid gap-6 sm:grid-cols-2">
              <FormInput
                control={control}
                name="contactName"
                label="Contact Name"
                placeholder="Manager Name"
              />
              <FormInput
                control={control}
                name="contactPhone"
                label="Contact Phone"
                placeholder="10-digit mobile number"
                maxLength={10}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                  form.setValue("contactPhone", digitsOnly, { shouldValidate: true });
                }}
              />
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <FormInput
                control={control}
                name="openingTime"
                label="Opening Time"
                type="time"
              />
              <FormInput
                control={control}
                name="closingTime"
                label="Closing Time"
                type="time"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold">Venue Images</label>
                <span className="text-xs text-muted-foreground">
                  {uploadedImages.length}/{MAX_VENUE_IMAGES} uploaded (optional)
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={handleImageFilesSelected}
              />
              <button
                type="button"
                disabled={uploadingImages || uploadedImages.length >= MAX_VENUE_IMAGES}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center transition-colors",
                  "hover:border-accent/50 hover:bg-brand-gradient-soft disabled:cursor-not-allowed disabled:opacity-50"
                )}
              >
                {uploadingImages ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin text-accent" />
                    <span className="text-sm font-semibold">Uploading venue images…</span>
                  </>
                ) : (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gradient-soft">
                      <ImagePlus className="h-5 w-5 text-accent" />
                    </span>
                    <span className="text-sm font-semibold">
                      Click to upload venue photos
                    </span>
                    <span className="text-xs text-muted-foreground">
                      PNG, JPG or WEBP · up to 10 MB each
                    </span>
                  </>
                )}
              </button>

              {imageError && (
                <p className="text-xs font-semibold text-destructive">{imageError}</p>
              )}

              {uploadedImages.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {uploadedImages.map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      className="group relative aspect-video overflow-hidden rounded-xl border border-border/70 bg-muted/30"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={formatImageUrl(url)}
                        alt={`Venue photo ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                      {index === 0 && (
                        <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                          Cover
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeUploadedImage(index)}
                        aria-label={`Remove venue photo ${index + 1}`}
                        className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white opacity-90 transition-opacity hover:bg-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-border/70 pt-6 sm:flex-row sm:justify-end">
              <Button asChild variant="outline">
                <Link href={ROUTES.SPORTS_OWNER_VENUES}>Cancel</Link>
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={formState.isSubmitting || !formState.isValid || uploadingImages}
                loading={formState.isSubmitting}
              >
                {formState.isSubmitting ? "Creating..." : "Create venue"}
              </Button>
            </div>
          </form>
        </Form>
      </Card>
    </PageContainer>
  );
}

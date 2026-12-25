import { zodResolver } from "@hookform/resolvers/zod";
import { Clock, type LucideIcon, Mail, MapPin, Phone } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useForm } from "react-hook-form";
import { type EnquiryInput, enquiryInputSchema } from "@ayurcare/shared";
import { FormError } from "../../components/FormError.tsx";
import { TextAreaField } from "../../components/TextAreaField.tsx";
import { TextField } from "../../components/TextField.tsx";
import { apiErrorMessage, apiPost } from "../../lib/api.ts";
import { hospital } from "../../lib/hospital.ts";
import { cardClass } from "../../lib/styles.ts";

export function ContactPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold text-emerald-900">Contact us</h1>
      <p className="mt-2 text-stone-700">
        Visit us, call us or send us a message. We are happy to help.
      </p>
      {/* Two cards of the same height: the map fills what the details leave free. */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section aria-labelledby="find-us" className={`flex flex-col gap-6 p-6 ${cardClass}`}>
          <h2 id="find-us" className="text-xl font-semibold text-emerald-900">
            Find us
          </h2>
          <InfoSection title="Address" icon={MapPin}>
            <address className="mt-1 text-stone-700 not-italic">
              {hospital.addressLines.map((line) => (
                <div key={line}>{line}</div>
              ))}
              <div className="mt-3 flex items-center gap-2">
                <Phone aria-hidden="true" className="size-4 shrink-0 text-emerald-700" />
                {hospital.phone}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <Mail aria-hidden="true" className="size-4 shrink-0 text-emerald-700" />
                {hospital.email}
              </div>
            </address>
          </InfoSection>
          <InfoSection title="Timings" icon={Clock}>
            <dl className="mt-1 space-y-2 text-stone-700">
              {hospital.timings.map(({ days, hours }) => (
                <div key={days}>
                  <dt>{days}</dt>
                  <dd className="text-stone-600">{hours}</dd>
                </div>
              ))}
            </dl>
          </InfoSection>
          <iframe
            title={`Map showing ${hospital.name}`}
            src={`https://www.google.com/maps?q=${encodeURIComponent(hospital.mapQuery)}&z=16&output=embed`}
            loading="lazy"
            allowFullScreen
            className="min-h-60 w-full flex-1 rounded-lg border border-emerald-900/10"
          />
        </section>
        <EnquiryForm />
      </div>
    </>
  );
}

function InfoSection(props: { title: string; icon: LucideIcon; children: ReactNode }) {
  const { title, icon: Icon, children } = props;
  return (
    <div className="flex gap-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-800 text-white">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0">
        <h3 className="font-semibold text-emerald-900">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function EnquiryForm() {
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(enquiryInputSchema),
    defaultValues: { name: "", phone: "", email: "", message: "" },
  });

  async function onSubmit(values: EnquiryInput) {
    try {
      await apiPost("/website/enquiries", values, { parse: () => undefined });
      setSent(true);
    } catch (err) {
      setError("root", { message: apiErrorMessage(err) });
    }
  }

  return (
    <section aria-labelledby="enquiry" className={`p-6 ${cardClass}`}>
      <h2 id="enquiry" className="text-xl font-semibold text-emerald-900">
        Send us a message
      </h2>
      {sent ? (
        <p role="status" className="mt-4 text-emerald-800">
          Thank you. We have your message and will contact you soon.
        </p>
      ) : (
        <form
          noValidate
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          className="mt-4 space-y-4"
        >
          <TextField
            {...register("name")}
            label="Name"
            autoComplete="name"
            error={errors.name?.message}
          />
          <TextField
            {...register("phone")}
            label="Phone"
            type="tel"
            autoComplete="tel"
            error={errors.phone?.message}
          />
          <TextField
            {...register("email")}
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
          />
          <TextAreaField
            {...register("message")}
            label="Message"
            rows={9}
            error={errors.message?.message}
          />
          <p className="text-sm text-stone-600">
            We use your details only to reply. Please don&apos;t send medical reports here. In an
            emergency, call your local emergency number.
          </p>
          <FormError message={errors.root?.message} />
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-md bg-emerald-800 px-5 py-2 font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {isSubmitting ? "Sending…" : "Send"}
          </button>
        </form>
      )}
    </section>
  );
}

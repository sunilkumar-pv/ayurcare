import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { type EnquiryInput, enquiryInputSchema } from "@ayurcare/shared";
import { FormError } from "../../components/FormError.tsx";
import { TextAreaField } from "../../components/TextAreaField.tsx";
import { TextField } from "../../components/TextField.tsx";
import { apiErrorMessage, apiPost } from "../../lib/api.ts";
import { hospital } from "../../lib/hospital.ts";

export function ContactPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold text-emerald-900">Contact us</h1>
      <div className="mt-6 grid items-start gap-8 md:grid-cols-2">
        <div className="space-y-6">
          <section aria-labelledby="address">
            <h2 id="address" className="font-semibold">
              Address
            </h2>
            <address className="mt-1 text-stone-700 not-italic">
              {hospital.addressLines.map((line) => (
                <div key={line}>{line}</div>
              ))}
              <div className="mt-2">{hospital.phone}</div>
              <div>{hospital.email}</div>
            </address>
          </section>
          <section aria-labelledby="timings">
            <h2 id="timings" className="font-semibold">
              Timings
            </h2>
            <dl className="mt-1 space-y-2 text-stone-700">
              {hospital.timings.map(({ days, hours }) => (
                <div key={days}>
                  <dt>{days}</dt>
                  <dd className="text-stone-600">{hours}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <EnquiryForm />
      </div>
    </>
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
    <section aria-labelledby="enquiry" className="rounded-xl border border-stone-200 bg-white p-6">
      <h2 id="enquiry" className="text-xl font-semibold">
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
            rows={5}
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
            className="rounded-md bg-emerald-800 px-5 py-2 font-medium text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {isSubmitting ? "Sending…" : "Send"}
          </button>
        </form>
      )}
    </section>
  );
}

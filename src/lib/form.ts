import { startTransition, type FormEvent } from "react";

/**
 * React 19 clears a <form action={fn}> after the action finishes, even when it
 * returned a validation error, which wipes everything the person typed. Submitting
 * through onSubmit instead runs the same action but leaves the fields (and any
 * attached photo) exactly as they were, so only the wrong field needs fixing.
 */
export function submitKeepingValues(formAction: (formData: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(() => formAction(formData));
  };
}

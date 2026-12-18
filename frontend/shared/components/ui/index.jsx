import React, { useEffect, useRef } from "react";

export function Button({
  quiet = false,
  className = "",
  type = "submit",
  ...props
}) {
  return (
    <button
      type={type}
      className={quiet ? "quiet " + className : className}
      {...props}
    />
  );
}
export function Input({ label, ...props }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}
export function Select({ label, ...props }) {
  return (
    <label>
      {label}
      <select {...props} />
    </label>
  );
}
export function DateTimePicker(props) {
  return <Input {...props} type="datetime-local" />;
}
export function Card({ className = "", ...props }) {
  return <article className={"card " + className} {...props} />;
}
export function Badge({ status, children, ...props }) {
  return (
    <span className="tag" data-status={status} {...props}>
      {children ?? status.replaceAll("_", " ")}
    </span>
  );
}
export function Alert({ error = false, children }) {
  return children ? (
    <p role={error ? "alert" : "status"} className={error ? "error" : "notice"}>
      {children}
    </p>
  ) : null;
}
export function Modal(props) {
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  return <dialog ref={dialog} {...props} />;
}

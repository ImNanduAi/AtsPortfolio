export default function SetupNotice({ message }) {
  return (
    <div className="empty" role="alert">
      <strong>Finish the setup</strong>
      <span>{message || 'File storage is not connected yet.'}</span>
      <span>Set the R2_* environment variables (see README), then redeploy.</span>
    </div>
  );
}

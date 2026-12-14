import cover from "../assets/ui/adventure-cover.svg";

export default function AdventureIllustration() {
  return (
    <div className="hero-art" aria-hidden="true">
      <img className="hero-illustration" src={cover} alt="" width="640" height="440" />
    </div>
  );
}

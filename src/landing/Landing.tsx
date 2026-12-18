import { Hero } from "./Hero";
import { FileKinds } from "./FileKinds";
import { Statement } from "./Statement";
import { EvidenceLevels } from "./EvidenceLevels";
import { Registers } from "./Registers";
import { HowItWorks } from "./HowItWorks";
import { NexusBand } from "./NexusBand";
import { Outputs } from "./Outputs";
import { Examples } from "./Examples";
import { Closing, Limits } from "./Closing";

export function Landing() {
  return (
    <>
      <div className="hero-zone">
        <Hero />
        <FileKinds />
        <Statement />
      </div>
      <EvidenceLevels />
      <Registers />
      <HowItWorks />
      <NexusBand />
      <Outputs />
      <Examples />
      <Limits />
      <Closing />
    </>
  );
}

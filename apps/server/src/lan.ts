import { BlockList } from "node:net";
import { networkInterfaces } from "node:os";

export function localNetwork() {
  const peers = new BlockList();
  peers.addAddress("127.0.0.1");
  const addresses = Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    (entries ?? []).flatMap(({ address, cidr, family, internal }) => {
      if (internal || family !== "IPv4" || !cidr) return [];
      const prefix = Number(cidr.split("/")[1]);
      // A default route is not a local subnet.
      if (prefix === 0) return [];
      peers.addSubnet(address, prefix);
      return [{ name, address }];
    }),
  );
  return { addresses, peers };
}

export function httpOrigin(address: string, port: number) {
  return new URL(`http://${address}:${port}`).origin;
}

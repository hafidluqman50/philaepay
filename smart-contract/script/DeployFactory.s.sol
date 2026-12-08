// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {PhilaeAccountFactory} from "../src/accounts/PhilaeAccountFactory.sol";

contract DeployFactory is Script {
    function run() external returns (PhilaeAccountFactory factory) {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address verifier = vm.envAddress("VERIFIER_ADDRESS");

        vm.startBroadcast(deployerKey);
        factory = new PhilaeAccountFactory(verifier);
        vm.stopBroadcast();

        console.log("factory", address(factory));
    }
}

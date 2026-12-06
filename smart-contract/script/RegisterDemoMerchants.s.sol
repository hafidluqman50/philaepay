// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MerchantRegistry} from "../src/MerchantRegistry.sol";

contract RegisterDemoMerchants is Script {
    function run() external {
        MerchantRegistry registry = MerchantRegistry(vm.envAddress("REGISTRY_ADDRESS"));
        address payout = vm.envAddress("MERCHANT_ADDRESS");
        uint256 merchantKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(merchantKey);

        _register(registry, "Fresh Market", payout, 0, 0);
        _register(registry, "Lumen AI", payout, 1, 1);
        _register(registry, "CloudBox", payout, 1, 2);
        _register(registry, "News+", payout, 1, 3);
        _register(registry, "Tunes", payout, 1, 4);
        _register(registry, "City Power", payout, 4, 5);

        vm.stopBroadcast();
    }

    function _register(
        MerchantRegistry registry,
        string memory name,
        address payout,
        uint8 category,
        uint256 index
    ) internal {
        bytes32 publicKeyHash = keccak256(abi.encodePacked("mock-merchant-key:", index));
        string memory metadataURI =
            string.concat("https://api.philaepay.local/merchants/", vm.toString(index + 1), ".json");
        uint32 categoryMask = uint32(1) << category;
        uint256 merchantId = registry.register(publicKeyHash, metadataURI, category, categoryMask, payout);

        console2.log(name, merchantId);
    }
}
